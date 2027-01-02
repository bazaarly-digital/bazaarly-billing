-- Ease Bill · step 1: shops, staff roles, purities, today's rates, activity log.
-- One Ease Bill system serves many shops (decision 107). Every record carries its shop_id,
-- and 0099_shop_isolation.sql makes sure a signed-in user only ever reaches their own shop.
-- Every Ease Bill table starts with eb_. Safe to run more than once.

create extension if not exists pgcrypto;
-- earlier drafts of S1 (never deployed)
drop function if exists public.eb_save_rates(jsonb);
drop function if exists public.eb_link_staff(uuid,text,text);
drop function if exists public.eb_my_shops();
drop function if exists public.eb_set_shop(uuid);
drop table if exists public.eb_user_shop;

-- ── Shop's date (India) ─────────────────────────────────────────────
create or replace function public.eb_today() returns date
language sql stable as $$ select (now() at time zone 'Asia/Kolkata')::date $$;

-- ── Shops ───────────────────────────────────────────────────────────
-- Settings columns are added by later steps (billing, points, links ...).
create table if not exists public.eb_shop (
  id            uuid primary key default gen_random_uuid(),
  shop_name     text,
  short_name    text unique check (short_name is null or short_name ~ '^[a-z0-9]([a-z0-9-]{1,38}[a-z0-9])$'),
  business_type text not null default 'jewellery' check (business_type in ('jewellery')),  -- more types later (decision 107)
  created_at    timestamptz not null default now(),
  created_by    uuid references auth.users(id) on delete set null,
  updated_at    timestamptz not null default now()
);

alter table public.eb_shop add column if not exists branch_limit int not null default 1 check (branch_limit >= 1);  -- set by the plan (S3)
-- Plan and trial (decision 112). A new shop gets 7 days of everything in Pro; after that it is
-- read-only until it pays (see eb_shop_writable in 0007). paid_until is set by payment (S3) or by Bazaarly.
alter table public.eb_shop add column if not exists plan text not null default 'trial' check (plan in ('trial','starter','standard','pro'));
alter table public.eb_shop add column if not exists trial_ends_at timestamptz;
alter table public.eb_shop add column if not exists paid_until timestamptz;
alter table public.eb_shop add column if not exists owner_phone text;
update public.eb_shop set trial_ends_at = now() + interval '7 days' where plan = 'trial' and trial_ends_at is null;

-- One free trial per mobile number, kept even if the shop is later removed. Server only.
create table if not exists public.eb_trials (
  phone      text primary key,
  shop_id    uuid references public.eb_shop(id) on delete set null,
  started_at timestamptz not null default now()
);

-- ── Branches of a shop (decision 109). Every shop starts with one branch, "Main".
-- Address, phone, GSTIN and state are printed on that branch's bills; empty means use the shop's.
-- bill_prefix: the first branch may leave it empty and use the shop's; every other branch needs its own.
create table if not exists public.eb_branches (
  id          uuid primary key default gen_random_uuid(),
  shop_id     uuid not null references public.eb_shop(id) on delete restrict,
  name        text not null check (length(trim(name)) between 1 and 40),
  bill_prefix text check (bill_prefix is null or bill_prefix ~ '^[A-Z]{1,6}$'),
  address     text, phone text,
  gstin       text check (gstin is null or gstin ~ '^[0-9]{2}[A-Z0-9]{13}$'),
  state_name  text, state_code text check (state_code is null or state_code ~ '^[0-9]{2}$'),
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);
create unique index if not exists eb_branches_name on public.eb_branches(shop_id, lower(name));
create unique index if not exists eb_branches_prefix on public.eb_branches(shop_id, bill_prefix) where bill_prefix is not null;

-- ── Staff: one login belongs to one shop only (decision 109)
create table if not exists public.eb_staff (
  shop_id      uuid not null references public.eb_shop(id) on delete restrict,
  user_id      uuid not null references auth.users(id) on delete cascade,
  name         text not null check (length(trim(name)) between 1 and 60),
  role         text not null check (role in ('owner','manager','cashier')),
  branch_id    uuid references public.eb_branches(id),       -- where a manager or cashier works
  all_branches boolean not null default false,               -- a manager the owner lets see every branch
  active       boolean not null default true,
  login        text,                                          -- their mobile number or email, for the Staff page
  created_at   timestamptz not null default now(),
  primary key (shop_id, user_id)
);
alter table public.eb_staff add column if not exists login text;
create unique index if not exists eb_staff_one_shop on public.eb_staff(user_id);

-- The branch the owner (or an all-branch manager) is looking at; all_mode = "All branches"
create table if not exists public.eb_user_branch (
  user_id   uuid primary key references auth.users(id) on delete cascade,
  branch_id uuid references public.eb_branches(id) on delete cascade,
  all_mode  boolean not null default false
);

-- Who is signed in, their shop, role and branch. These read the login itself,
-- so they belong to the database owner; everything else runs as eb_api (see 0006).
create or replace function public.eb_uid() returns uuid
language sql stable security definer set search_path = public as $$ select auth.uid() $$;

create or replace function public.eb_shop_id() returns uuid
language sql stable security definer set search_path = public as $$
  select shop_id from public.eb_staff where user_id = auth.uid() and active
$$;

create or replace function public.eb_role() returns text
language sql stable security definer set search_path = public as $$
  select role from public.eb_staff where user_id = auth.uid() and active
$$;

create or replace function public.eb_staff_name() returns text
language sql stable security definer set search_path = public as $$
  select name from public.eb_staff where user_id = auth.uid()
$$;

-- Owner, or a manager allowed to see every branch
create or replace function public.eb_all_branches() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role = 'owner' or all_branches from public.eb_staff where user_id = auth.uid() and active), false)
$$;

-- The branch this login is working in now. null = the owner chose "All branches" (look, but not bill).
create or replace function public.eb_branch_id() returns uuid
language plpgsql stable security definer set search_path = public as $$
declare s public.eb_staff; u public.eb_user_branch; v uuid;
begin
  select * into s from public.eb_staff where user_id = auth.uid() and active;
  if s.user_id is null then return null; end if;
  if s.role = 'owner' or s.all_branches then
    select * into u from public.eb_user_branch where user_id = auth.uid();
    if u.all_mode then return null; end if;
    select id into v from public.eb_branches where id = u.branch_id and shop_id = s.shop_id and active;
  else
    select id into v from public.eb_branches where id = s.branch_id and shop_id = s.shop_id and active;
  end if;
  if v is null then
    select id into v from public.eb_branches where shop_id = s.shop_id and active order by created_at limit 1;
  end if;
  return v;
end $$;

-- For changes that happen at a counter: bills, stock, cash, day close
create or replace function public.eb_need_branch() returns uuid
language plpgsql stable security definer set search_path = public as $$
declare v uuid := public.eb_branch_id();
begin
  if v is null then raise exception 'Choose a branch in the top bar first'; end if;
  return v;
end $$;

-- ── Activity log: nobody can change or delete a row ─────────────────
create table if not exists public.eb_activity_log (
  id        bigserial primary key,
  shop_id   uuid not null default public.eb_shop_id() references public.eb_shop(id) on delete restrict,
  at        timestamptz not null default now(),
  user_id   uuid,
  user_name text,
  action    text not null,
  details   jsonb not null default '{}'::jsonb,
  branch_id uuid default public.eb_branch_id() references public.eb_branches(id)
);

create or replace function public.eb_log_is_permanent() returns trigger
language plpgsql as $$
begin
  raise exception 'The activity log cannot be changed or deleted';
end $$;

drop trigger if exists eb_activity_log_permanent on public.eb_activity_log;
create trigger eb_activity_log_permanent
  before update or delete on public.eb_activity_log
  for each row execute function public.eb_log_is_permanent();

drop trigger if exists eb_activity_log_no_truncate on public.eb_activity_log;
create trigger eb_activity_log_no_truncate
  before truncate on public.eb_activity_log
  for each statement execute function public.eb_log_is_permanent();

create or replace function public.eb_log(p_action text, p_details jsonb default '{}'::jsonb) returns void
language sql security definer set search_path = public as $$
  insert into public.eb_activity_log(user_id, user_name, action, details)
  values (public.eb_uid(), public.eb_staff_name(), p_action, coalesce(p_details, '{}'::jsonb))
$$;
revoke all on function public.eb_log(text, jsonb) from public, anon, authenticated;

-- ── Purities ────────────────────────────────────────────────────────
create table if not exists public.eb_purities (
  id           uuid primary key default gen_random_uuid(),
  shop_id      uuid not null default public.eb_shop_id() references public.eb_shop(id) on delete restrict,
  metal        text not null check (metal in ('gold','silver','platinum')),
  code         text not null check (length(trim(code)) between 1 and 12),
  label        text not null,
  fineness_pct numeric(5,2) not null check (fineness_pct > 0 and fineness_pct <= 100),
  is_base      boolean not null default false,   -- 24K / 999: the reference rate for its metal
  fill_from_base boolean not null default false, -- suggest rate = base rate × fineness %
  sort         int not null default 100,
  active       boolean not null default true,
  created_at   timestamptz not null default now()
);
create unique index if not exists eb_purities_code on public.eb_purities(shop_id, code);
create unique index if not exists eb_purities_one_base on public.eb_purities(shop_id, metal) where is_base;
-- A new shop's starting purities are added by eb_create_shop below.

-- ── Daily rates (₹ per gram, before GST) ────────────────────────────
create table if not exists public.eb_daily_rates (
  shop_id    uuid not null default public.eb_shop_id() references public.eb_shop(id) on delete restrict,
  branch_id  uuid references public.eb_branches(id),   -- null = the whole shop; set = only that branch, that day
  rate_date  date not null,
  purity_id  uuid not null references public.eb_purities(id) on delete restrict,
  rate_per_g numeric(12,2) not null check (rate_per_g > 0 and rate_per_g < 10000000),
  set_by     uuid references auth.users(id) on delete set null,
  set_by_name text,
  set_at     timestamptz not null default now(),
  id         bigserial primary key
);
create unique index if not exists eb_rates_shop on public.eb_daily_rates(shop_id, rate_date, purity_id) where branch_id is null;
create unique index if not exists eb_rates_branch on public.eb_daily_rates(shop_id, rate_date, purity_id, branch_id) where branch_id is not null;

-- Today's rate for a purity at the current branch: the branch's own rate if it set one, else the shop's
create or replace function public.eb_rate(p_purity uuid) returns numeric
language sql stable security definer set search_path = public as $$
  select rate_per_g from public.eb_daily_rates
   where rate_date = public.eb_today() and purity_id = p_purity and (branch_id is null or branch_id = public.eb_branch_id())
   order by branch_id nulls last limit 1
$$;

-- Save today's rates. Owner and Manager only. Logs old → new for each change.
-- p_rates: [{"purity_id": "...", "rate": 11550}, ...]
create or replace function public.eb_save_rates(p_rates jsonb, p_branch_only boolean default false) returns int
language plpgsql security definer set search_path = public as $$
declare
  r jsonb; v_pid uuid; v_rate numeric; v_old numeric; v_code text; n int := 0;
  v_changes jsonb := '[]'::jsonb; v_branch uuid;
begin
  if coalesce(public.eb_role(), '') not in ('owner','manager') then
    raise exception 'Only the owner or a manager can set rates';
  end if;
  if jsonb_typeof(p_rates) <> 'array' or jsonb_array_length(p_rates) = 0 then
    raise exception 'No rates given';
  end if;
  if p_branch_only then v_branch := public.eb_need_branch(); end if;   -- null = the whole shop
  for r in select * from jsonb_array_elements(p_rates) loop
    v_pid := (r->>'purity_id')::uuid;
    v_rate := round((r->>'rate')::numeric, 2);
    select code into v_code from public.eb_purities where id = v_pid and active;
    if v_code is null then raise exception 'Unknown purity'; end if;
    if v_rate is null or v_rate <= 0 then raise exception 'Rate for % must be more than 0', v_code; end if;
    select rate_per_g into v_old from public.eb_daily_rates
     where rate_date = public.eb_today() and purity_id = v_pid and branch_id is not distinct from v_branch;
    if v_old is distinct from v_rate then
      if v_branch is null then
        insert into public.eb_daily_rates(rate_date, purity_id, rate_per_g, set_by, set_by_name, set_at)
        values (public.eb_today(), v_pid, v_rate, public.eb_uid(), public.eb_staff_name(), now())
        on conflict (shop_id, rate_date, purity_id) where branch_id is null do update
          set rate_per_g = excluded.rate_per_g, set_by = excluded.set_by, set_by_name = excluded.set_by_name, set_at = excluded.set_at;
      else
        insert into public.eb_daily_rates(branch_id, rate_date, purity_id, rate_per_g, set_by, set_by_name, set_at)
        values (v_branch, public.eb_today(), v_pid, v_rate, public.eb_uid(), public.eb_staff_name(), now())
        on conflict (shop_id, rate_date, purity_id, branch_id) where branch_id is not null do update
          set rate_per_g = excluded.rate_per_g, set_by = excluded.set_by, set_by_name = excluded.set_by_name, set_at = excluded.set_at;
      end if;
      v_changes := v_changes || jsonb_build_object('purity', v_code, 'old', v_old, 'new', v_rate);
      n := n + 1;
    end if;
  end loop;
  if n > 0 then
    perform public.eb_log('rates.saved', jsonb_build_object('date', public.eb_today(), 'changes', v_changes,
      'branch', (select name from public.eb_branches where id = v_branch)));
  end if;
  return n;
end $$;

-- A branch goes back to the shop's rate for today (the change is kept in the activity log)
create or replace function public.eb_clear_branch_rates() returns int
language plpgsql security definer set search_path = public as $$
declare v_branch uuid; v_old jsonb; n int;
begin
  if coalesce(public.eb_role(), '') not in ('owner','manager') then raise exception 'Only the owner or a manager can set rates'; end if;
  v_branch := public.eb_need_branch();
  select jsonb_agg(jsonb_build_object('purity', p.code, 'old', r.rate_per_g)), count(*) into v_old, n
    from public.eb_daily_rates r join public.eb_purities p on p.id = r.purity_id
   where r.branch_id = v_branch and r.rate_date = public.eb_today();
  if n = 0 then return 0; end if;
  delete from public.eb_daily_rates where branch_id = v_branch and rate_date = public.eb_today();
  perform public.eb_log('rates.branch_cleared', jsonb_build_object('date', public.eb_today(), 'branch',
    (select name from public.eb_branches where id = v_branch), 'changes', v_old));
  return n;
end $$;

-- Add a shop's own purity (e.g. Silver 80%). Owner only.
create or replace function public.eb_add_purity(p_metal text, p_code text, p_label text, p_fineness numeric) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if public.eb_role() is distinct from 'owner' then raise exception 'Only the owner can add a purity'; end if;
  insert into public.eb_purities(metal, code, label, fineness_pct, fill_from_base, sort)
  values (p_metal, upper(trim(p_code)), coalesce(nullif(trim(p_label),''), 'own purity'), p_fineness, false, 90)
  returning id into v_id;
  perform public.eb_log('purity.added', jsonb_build_object('metal', p_metal, 'code', upper(trim(p_code)), 'fineness', p_fineness));
  return v_id;
end $$;

-- ── Create a shop: the signed-in person becomes its owner ───────────
-- p = { shop_name, short_name?, owner_name, business_type? }. Sign-up with mobile OTP (S2) calls this.
create or replace function public.eb_create_shop(p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_id uuid; v_branch uuid; v_short text := lower(nullif(trim(p->>'short_name'), ''));
  v_phone text; v_login text; v_state text := nullif(p->>'state_code', '');
begin
  if v_uid is null then raise exception 'Please sign in'; end if;
  select nullif(phone, ''), coalesce(nullif(phone, ''), email) into v_phone, v_login from auth.users where id = v_uid;
  if length(trim(coalesce(p->>'shop_name', ''))) < 2 then raise exception 'Enter the shop name'; end if;
  if length(trim(coalesce(p->>'owner_name', ''))) < 1 then raise exception 'Enter your name'; end if;
  if exists (select 1 from public.eb_staff where user_id = v_uid) then
    raise exception 'This login already belongs to a shop. Add more branches in Settings instead.';
  end if;
  if v_short is not null and exists (select 1 from public.eb_shop where short_name = v_short) then
    raise exception 'That short name is taken. Try another.';
  end if;
  if v_phone is not null and exists (select 1 from public.eb_trials where phone = v_phone) then
    raise exception 'This mobile number has already used its free trial. Please contact Bazaarly to continue.';
  end if;
  if v_state is not null and v_state !~ '^[0-9]{2}$' then raise exception 'Pick your state'; end if;
  -- the owner must agree to the current Terms and Privacy Policy (decision 122; eb_terms_version is in 0010)
  if p->>'terms_version' is distinct from public.eb_terms_version() then
    raise exception 'Please tick that you agree to the Terms of Service and Privacy Policy';
  end if;
  -- 7-day trial with everything in Pro, including 2 branches (decision 112)
  insert into public.eb_shop(shop_name, short_name, business_type, created_by, plan, trial_ends_at, branch_limit, owner_phone, state_code, state_name)
  values (trim(p->>'shop_name'), v_short, coalesce(nullif(p->>'business_type', ''), 'jewellery'), v_uid, 'trial', now() + interval '7 days', 2, v_phone,
          v_state, nullif(trim(p->>'state_name'), '')) returning id into v_id;
  if v_phone is not null then insert into public.eb_trials(phone, shop_id) values (v_phone, v_id); end if;
  insert into public.eb_branches(shop_id, name) values (v_id, 'Main') returning id into v_branch;
  insert into public.eb_staff(shop_id, user_id, name, role, branch_id, login) values (v_id, v_uid, trim(p->>'owner_name'), 'owner', v_branch, v_login);
  insert into public.eb_purities (shop_id, metal, code, label, fineness_pct, is_base, fill_from_base, sort) values
    (v_id, 'gold',   '24K', '999 · used for old gold value', 99.90, true,  false, 10),
    (v_id, 'gold',   '22K', '916 · most jewellery',          91.60, false, true,  20),
    (v_id, 'gold',   '18K', '750',                           75.00, false, true,  30),
    (v_id, 'silver', '999', 'pure silver',                   99.90, true,  false, 40);
  insert into public.eb_activity_log(shop_id, branch_id, user_id, user_name, action, details)
  values (v_id, v_branch, v_uid, trim(p->>'owner_name'), 'shop.created', jsonb_build_object('shop_name', trim(p->>'shop_name'), 'short_name', v_short));
  perform public.eb_record_terms(v_id, v_uid, trim(p->>'owner_name'));
  return v_id;
end $$;

-- Branches this login may pick in the top bar (owner and all-branch managers: every active branch)
create or replace function public.eb_my_branches() returns table(branch_id uuid, name text, current boolean)
language sql stable security definer set search_path = public as $$
  select b.id, b.name, b.id is not distinct from public.eb_branch_id()
    from public.eb_branches b
   where b.shop_id = public.eb_shop_id() and b.active
     and (public.eb_all_branches() or b.id = public.eb_branch_id())
   order by b.created_at
$$;

-- Pick a branch; null = "All branches" (reports and lists only)
create or replace function public.eb_set_branch(p_branch uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.eb_all_branches() then raise exception 'You work in one branch only'; end if;
  if p_branch is not null and not exists (select 1 from public.eb_branches where id = p_branch and shop_id = public.eb_shop_id() and active) then
    raise exception 'Branch not found';
  end if;
  insert into public.eb_user_branch(user_id, branch_id, all_mode) values (auth.uid(), p_branch, p_branch is null)
  on conflict (user_id) do update set branch_id = excluded.branch_id, all_mode = excluded.all_mode;
end $$;

-- ── Branches (owner). p = { id?, name, bill_prefix, address, phone, gstin, state_name, state_code, active }
-- Runs as the database owner (it looks at every branch's bills and stock), so every query names the shop.
create or replace function public.eb_save_branch(p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid := nullif(p->>'id', '')::uuid; v_shop public.eb_shop; v_old public.eb_branches; v_first uuid;
  v_prefix text := upper(nullif(trim(p->>'bill_prefix'), '')); v_active boolean := coalesce((p->>'active')::boolean, true);
begin
  if public.eb_role() is distinct from 'owner' then raise exception 'Only the owner can change branches'; end if;
  perform public.eb_shop_writable();
  select * into v_shop from public.eb_shop where id = public.eb_shop_id();
  if v_shop.id is null then raise exception 'Please sign in'; end if;
  select id into v_first from public.eb_branches where shop_id = v_shop.id order by created_at limit 1;
  if v_id is not null then
    select * into v_old from public.eb_branches where id = v_id and shop_id = v_shop.id;
    if v_old.id is null then raise exception 'Branch not found'; end if;
  elsif (select count(*) from public.eb_branches where shop_id = v_shop.id and active) >= v_shop.branch_limit then
    raise exception 'Your plan allows % branch%. Upgrade to the Pro plan to add more.', v_shop.branch_limit, case when v_shop.branch_limit = 1 then '' else 'es' end;
  end if;
  if length(trim(coalesce(p->>'name', ''))) = 0 then raise exception 'Enter the branch name'; end if;
  if v_prefix is null and v_id is distinct from v_first then raise exception 'Each extra branch needs its own bill prefix, e.g. TPT'; end if;
  if v_prefix is not null and v_prefix = v_shop.bill_prefix and v_id is distinct from v_first then
    raise exception 'The bill prefix % is the shop''s main prefix. Pick another for this branch.', v_prefix;
  end if;
  if v_old.id is not null and v_prefix is distinct from v_old.bill_prefix and exists (select 1 from public.eb_bills where shop_id = v_shop.id and branch_id = v_id) then
    raise exception 'This branch already has bills, so its bill prefix cannot change';
  end if;
  if v_old.id is not null and v_old.active and not v_active then
    if v_id = v_first then raise exception 'The first branch cannot be closed'; end if;
    if exists (select 1 from public.eb_pieces where shop_id = v_shop.id and branch_id = v_id and status in ('in_stock','in_transit')) then
      raise exception 'Move or sell this branch''s stock before closing it';
    end if;
  end if;
  if v_old.id is not null and not v_old.active and v_active and (select count(*) from public.eb_branches where shop_id = v_shop.id and active) >= v_shop.branch_limit then
    raise exception 'Your plan allows % branch%.', v_shop.branch_limit, case when v_shop.branch_limit = 1 then '' else 'es' end;
  end if;
  if v_id is null then
    insert into public.eb_branches(shop_id, name, bill_prefix, address, phone, gstin, state_name, state_code)
    values (v_shop.id, trim(p->>'name'), v_prefix, public.eb_j_text(p,'address'), public.eb_j_text(p,'phone'), upper(public.eb_j_text(p,'gstin')),
            public.eb_j_text(p,'state_name'), public.eb_j_text(p,'state_code')) returning id into v_id;
    perform public.eb_log('branch.added', jsonb_build_object('name', trim(p->>'name'), 'bill_prefix', v_prefix));
  else
    update public.eb_branches set name = trim(p->>'name'), bill_prefix = v_prefix, address = public.eb_j_text(p,'address'), phone = public.eb_j_text(p,'phone'),
      gstin = upper(public.eb_j_text(p,'gstin')), state_name = public.eb_j_text(p,'state_name'), state_code = public.eb_j_text(p,'state_code'), active = v_active
    where id = v_id;
    perform public.eb_log('branch.changed', jsonb_build_object('name', trim(p->>'name'), 'active', v_active));
  end if;
  return v_id;
exception when unique_violation then raise exception 'Another branch already has that name or bill prefix';
end $$;

-- ── Staff (owner). The server creates the login first; one login belongs to one shop.
-- p_branch: where they work; p_all: a manager who may see every branch.
create or replace function public.eb_link_staff(p_user uuid, p_name text, p_role text, p_branch uuid default null, p_all boolean default false) returns void
language plpgsql security definer set search_path = public as $$
declare v_shop uuid := public.eb_shop_id(); v_cur public.eb_staff; v_branch uuid;
begin
  if public.eb_role() is distinct from 'owner' then raise exception 'Only the owner can add staff'; end if;
  perform public.eb_shop_writable();   -- not while the shop is read-only (0007)
  perform public.eb_check_staff_room(p_user);   -- the plan's staff limit (0008)
  if p_role not in ('manager','cashier') then raise exception 'Pick Manager or Cashier'; end if;
  if length(trim(coalesce(p_name, ''))) not between 1 and 60 then raise exception 'Enter a name (up to 60 letters)'; end if;
  v_branch := coalesce(p_branch, (select id from public.eb_branches where shop_id = v_shop and active order by created_at limit 1));
  if not exists (select 1 from public.eb_branches where id = v_branch and shop_id = v_shop and active) then raise exception 'Pick a branch'; end if;
  select * into v_cur from public.eb_staff where user_id = p_user;
  if v_cur.user_id is not null and v_cur.shop_id <> v_shop then
    if v_cur.active then
      raise exception 'That login already works in another shop on Ease Bill. Use another mobile number, or that shop must switch them off first.';
    end if;
    delete from public.eb_staff where user_id = p_user;          -- switched off there: free to join this shop
    delete from public.eb_user_branch where user_id = p_user;
  end if;
  if v_cur.role = 'owner' and v_cur.shop_id = v_shop then raise exception 'That person is the owner'; end if;
  insert into public.eb_staff(shop_id, user_id, name, role, branch_id, all_branches, active, login)
  values (v_shop, p_user, trim(p_name), p_role, v_branch, p_role = 'manager' and coalesce(p_all, false), true,
          (select coalesce(nullif(phone, ''), email) from auth.users where id = p_user))
  on conflict (shop_id, user_id) do update set name = excluded.name, role = excluded.role, branch_id = excluded.branch_id,
    all_branches = excluded.all_branches, active = true, login = excluded.login;
  perform public.eb_log('staff.added', jsonb_build_object('name', trim(p_name), 'role', p_role,
    'branch', (select name from public.eb_branches where id = v_branch), 'all_branches', p_role = 'manager' and coalesce(p_all, false)));
end $$;

create or replace function public.eb_set_staff_active(p_user uuid, p_active boolean) returns void
language plpgsql security definer set search_path = public as $$
declare v_name text;
begin
  if public.eb_role() is distinct from 'owner' then raise exception 'Only the owner can change staff'; end if;
  if p_active then perform public.eb_check_staff_room(p_user); end if;   -- the plan's staff limit (0008)
  update public.eb_staff set active = p_active where user_id = p_user and shop_id = public.eb_shop_id() and role <> 'owner' returning name into v_name;
  if v_name is null then raise exception 'Staff not found'; end if;
  perform public.eb_log(case when p_active then 'staff.enabled' else 'staff.disabled' end, jsonb_build_object('name', v_name));
end $$;

-- For the server only (service key): the login id for an email, to link an existing login
create or replace function public.eb_user_id_by_email(p_email text) returns uuid
language sql stable security definer set search_path = public as $$
  select id from auth.users where lower(email) = lower(trim(p_email)) limit 1
$$;
revoke all on function public.eb_user_id_by_email(text) from public, anon, authenticated;
grant execute on function public.eb_user_id_by_email(text) to service_role;

-- ── Row level security and grants: see 0099_shop_isolation.sql ──────
revoke all on function public.eb_create_shop(jsonb), public.eb_my_branches(), public.eb_set_branch(uuid),
  public.eb_link_staff(uuid,text,text,uuid,boolean), public.eb_save_branch(jsonb), public.eb_clear_branch_rates() from public, anon;
grant execute on function public.eb_create_shop(jsonb), public.eb_my_branches(), public.eb_set_branch(uuid),
  public.eb_link_staff(uuid,text,text,uuid,boolean), public.eb_save_branch(jsonb), public.eb_clear_branch_rates(),
  public.eb_role(), public.eb_shop_id(), public.eb_branch_id(), public.eb_all_branches(), public.eb_uid(), public.eb_today() to authenticated;
