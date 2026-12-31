-- Ease Bill · step 1: shops, staff roles, purities, today's rates, activity log.
-- One Ease Bill system serves many shops (decision 107). Every record carries its shop_id,
-- and 0006_shop_isolation.sql makes sure a signed-in user only ever reaches their own shop.
-- Every Ease Bill table starts with eb_. Safe to run more than once.

create extension if not exists pgcrypto;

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

-- ── Staff: one row per person per shop (one login can work in several shops)
create table if not exists public.eb_staff (
  shop_id    uuid not null references public.eb_shop(id) on delete restrict,
  user_id    uuid not null references auth.users(id) on delete cascade,
  name       text not null check (length(trim(name)) between 1 and 60),
  role       text not null check (role in ('owner','manager','cashier')),
  active     boolean not null default true,
  created_at timestamptz not null default now(),
  primary key (shop_id, user_id)
);
create index if not exists eb_staff_user on public.eb_staff(user_id);

-- The shop each login is working in right now (chosen with the shop switcher)
create table if not exists public.eb_user_shop (
  user_id uuid primary key references auth.users(id) on delete cascade,
  shop_id uuid not null references public.eb_shop(id) on delete cascade
);

-- Who is signed in, and which shop they are working in. These read the login itself,
-- so they belong to the database owner; everything else runs as eb_api (see 0006).
create or replace function public.eb_uid() returns uuid
language sql stable security definer set search_path = public as $$ select auth.uid() $$;

create or replace function public.eb_shop_id() returns uuid
language sql stable security definer set search_path = public as $$
  select s.shop_id from public.eb_staff s
    left join public.eb_user_shop u on u.user_id = s.user_id and u.shop_id = s.shop_id
   where s.user_id = auth.uid() and s.active
   order by (u.shop_id is not null) desc, s.created_at
   limit 1
$$;

create or replace function public.eb_role() returns text
language sql stable security definer set search_path = public as $$
  select role from public.eb_staff where user_id = auth.uid() and shop_id = public.eb_shop_id() and active
$$;

create or replace function public.eb_staff_name() returns text
language sql stable security definer set search_path = public as $$
  select name from public.eb_staff where user_id = auth.uid() and shop_id = public.eb_shop_id()
$$;

-- ── Activity log: nobody can change or delete a row ─────────────────
create table if not exists public.eb_activity_log (
  id        bigserial primary key,
  shop_id   uuid not null default public.eb_shop_id() references public.eb_shop(id) on delete restrict,
  at        timestamptz not null default now(),
  user_id   uuid,
  user_name text,
  action    text not null,
  details   jsonb not null default '{}'::jsonb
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
  rate_date  date not null,
  purity_id  uuid not null references public.eb_purities(id) on delete restrict,
  rate_per_g numeric(12,2) not null check (rate_per_g > 0 and rate_per_g < 10000000),
  set_by     uuid references auth.users(id) on delete set null,
  set_by_name text,
  set_at     timestamptz not null default now(),
  primary key (shop_id, rate_date, purity_id)
);

-- Save today's rates. Owner and Manager only. Logs old → new for each change.
-- p_rates: [{"purity_id": "...", "rate": 11550}, ...]
create or replace function public.eb_save_rates(p_rates jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare
  r jsonb; v_pid uuid; v_rate numeric; v_old numeric; v_code text; n int := 0;
  v_changes jsonb := '[]'::jsonb;
begin
  if coalesce(public.eb_role(), '') not in ('owner','manager') then
    raise exception 'Only the owner or a manager can set rates';
  end if;
  if jsonb_typeof(p_rates) <> 'array' or jsonb_array_length(p_rates) = 0 then
    raise exception 'No rates given';
  end if;
  for r in select * from jsonb_array_elements(p_rates) loop
    v_pid := (r->>'purity_id')::uuid;
    v_rate := round((r->>'rate')::numeric, 2);
    select code into v_code from public.eb_purities where id = v_pid and active;
    if v_code is null then raise exception 'Unknown purity'; end if;
    if v_rate is null or v_rate <= 0 then raise exception 'Rate for % must be more than 0', v_code; end if;
    select rate_per_g into v_old from public.eb_daily_rates where rate_date = public.eb_today() and purity_id = v_pid;
    if v_old is distinct from v_rate then
      insert into public.eb_daily_rates(rate_date, purity_id, rate_per_g, set_by, set_by_name, set_at)
      values (public.eb_today(), v_pid, v_rate, public.eb_uid(), public.eb_staff_name(), now())
      on conflict (shop_id, rate_date, purity_id) do update
        set rate_per_g = excluded.rate_per_g, set_by = excluded.set_by,
            set_by_name = excluded.set_by_name, set_at = excluded.set_at;
      v_changes := v_changes || jsonb_build_object('purity', v_code, 'old', v_old, 'new', v_rate);
      n := n + 1;
    end if;
  end loop;
  if n > 0 then
    perform public.eb_log('rates.saved', jsonb_build_object('date', public.eb_today(), 'changes', v_changes));
  end if;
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
declare v_uid uuid := auth.uid(); v_id uuid; v_short text := lower(nullif(trim(p->>'short_name'), ''));
begin
  if v_uid is null then raise exception 'Please sign in'; end if;
  if length(trim(coalesce(p->>'shop_name', ''))) < 2 then raise exception 'Enter the shop name'; end if;
  if length(trim(coalesce(p->>'owner_name', ''))) < 1 then raise exception 'Enter your name'; end if;
  if (select count(*) from public.eb_staff where user_id = v_uid and role = 'owner') >= 5 then
    raise exception 'One login can own up to 5 shops. Contact Bazaarly for more.';
  end if;
  if v_short is not null and exists (select 1 from public.eb_shop where short_name = v_short) then
    raise exception 'That short name is taken. Try another.';
  end if;
  insert into public.eb_shop(shop_name, short_name, business_type, created_by)
  values (trim(p->>'shop_name'), v_short, coalesce(nullif(p->>'business_type', ''), 'jewellery'), v_uid) returning id into v_id;
  insert into public.eb_staff(shop_id, user_id, name, role) values (v_id, v_uid, trim(p->>'owner_name'), 'owner');
  insert into public.eb_user_shop(user_id, shop_id) values (v_uid, v_id) on conflict (user_id) do update set shop_id = excluded.shop_id;
  insert into public.eb_purities (shop_id, metal, code, label, fineness_pct, is_base, fill_from_base, sort) values
    (v_id, 'gold',   '24K', '999 · used for old gold value', 99.90, true,  false, 10),
    (v_id, 'gold',   '22K', '916 · most jewellery',          91.60, false, true,  20),
    (v_id, 'gold',   '18K', '750',                           75.00, false, true,  30),
    (v_id, 'silver', '999', 'pure silver',                   99.90, true,  false, 40);
  insert into public.eb_activity_log(shop_id, user_id, user_name, action, details)
  values (v_id, v_uid, trim(p->>'owner_name'), 'shop.created', jsonb_build_object('shop_name', trim(p->>'shop_name'), 'short_name', v_short));
  return v_id;
end $$;

-- Shops this login works in, for the shop switcher
create or replace function public.eb_my_shops() returns table(shop_id uuid, shop_name text, role text, current boolean)
language sql stable security definer set search_path = public as $$
  select s.shop_id, sh.shop_name, s.role, s.shop_id = public.eb_shop_id()
    from public.eb_staff s join public.eb_shop sh on sh.id = s.shop_id
   where s.user_id = auth.uid() and s.active order by sh.shop_name
$$;

create or replace function public.eb_set_shop(p_shop uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.eb_staff where user_id = auth.uid() and shop_id = p_shop and active) then
    raise exception 'You do not work in that shop';
  end if;
  insert into public.eb_user_shop(user_id, shop_id) values (auth.uid(), p_shop) on conflict (user_id) do update set shop_id = excluded.shop_id;
end $$;

-- ── Staff of the current shop (owner only). The server creates the login first.
create or replace function public.eb_link_staff(p_user uuid, p_name text, p_role text) returns void
language plpgsql security definer set search_path = public as $$
declare v_old text;
begin
  if public.eb_role() is distinct from 'owner' then raise exception 'Only the owner can add staff'; end if;
  if p_role not in ('manager','cashier') then raise exception 'Pick Manager or Cashier'; end if;
  if length(trim(coalesce(p_name, ''))) not between 1 and 60 then raise exception 'Enter a name (up to 60 letters)'; end if;
  select role into v_old from public.eb_staff where user_id = p_user and shop_id = public.eb_shop_id();
  if v_old = 'owner' then raise exception 'That person is the owner'; end if;
  insert into public.eb_staff(shop_id, user_id, name, role, active) values (public.eb_shop_id(), p_user, trim(p_name), p_role, true)
  on conflict (shop_id, user_id) do update set name = excluded.name, role = excluded.role, active = true;
  perform public.eb_log('staff.added', jsonb_build_object('name', trim(p_name), 'role', p_role));
end $$;

create or replace function public.eb_set_staff_active(p_user uuid, p_active boolean) returns void
language plpgsql security definer set search_path = public as $$
declare v_name text;
begin
  if public.eb_role() is distinct from 'owner' then raise exception 'Only the owner can change staff'; end if;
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

-- ── Row level security and grants: see 0006_shop_isolation.sql ──────
revoke all on function public.eb_create_shop(jsonb), public.eb_my_shops(), public.eb_set_shop(uuid) from public, anon;
grant execute on function public.eb_create_shop(jsonb), public.eb_my_shops(), public.eb_set_shop(uuid),
  public.eb_role(), public.eb_shop_id(), public.eb_uid(), public.eb_today() to authenticated;
