-- Ease Bill · step 1: staff roles, purities, today's rates, activity log.
-- Runs in the SAME Supabase project as the shop's online store.
-- Every Ease Bill table starts with eb_ so it never clashes with store tables.
-- Safe to run more than once.

create extension if not exists pgcrypto;

-- ── Shop's date (India) ─────────────────────────────────────────────
create or replace function public.eb_today() returns date
language sql stable as $$ select (now() at time zone 'Asia/Kolkata')::date $$;

-- ── Staff ───────────────────────────────────────────────────────────
create table if not exists public.eb_staff (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  name       text not null check (length(trim(name)) between 1 and 60),
  role       text not null check (role in ('owner','manager','cashier')),
  active     boolean not null default true,
  created_at timestamptz not null default now()
);

create or replace function public.eb_role() returns text
language sql stable security definer set search_path = public as $$
  select role from public.eb_staff where user_id = auth.uid() and active
$$;

create or replace function public.eb_staff_name() returns text
language sql stable security definer set search_path = public as $$
  select name from public.eb_staff where user_id = auth.uid()
$$;

-- ── Activity log: nobody can change or delete a row ─────────────────
create table if not exists public.eb_activity_log (
  id        bigserial primary key,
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
  values (auth.uid(), public.eb_staff_name(), p_action, coalesce(p_details, '{}'::jsonb))
$$;
revoke all on function public.eb_log(text, jsonb) from public, anon, authenticated;

-- ── Purities ────────────────────────────────────────────────────────
create table if not exists public.eb_purities (
  id           uuid primary key default gen_random_uuid(),
  metal        text not null check (metal in ('gold','silver','platinum')),
  code         text not null unique check (length(trim(code)) between 1 and 12),
  label        text not null,
  fineness_pct numeric(5,2) not null check (fineness_pct > 0 and fineness_pct <= 100),
  is_base      boolean not null default false,   -- 24K / 999: the reference rate for its metal
  fill_from_base boolean not null default false, -- suggest rate = base rate × fineness %
  sort         int not null default 100,
  active       boolean not null default true,
  created_at   timestamptz not null default now()
);
create unique index if not exists eb_purities_one_base on public.eb_purities(metal) where is_base;

insert into public.eb_purities (metal, code, label, fineness_pct, is_base, fill_from_base, sort) values
  ('gold',   '24K', '999 · used for old gold value', 99.90, true,  false, 10),
  ('gold',   '22K', '916 · most jewellery',          91.60, false, true,  20),
  ('gold',   '18K', '750',                           75.00, false, true,  30),
  ('silver', '999', 'pure silver',                   99.90, true,  false, 40)
on conflict (code) do nothing;

-- ── Daily rates (₹ per gram, before GST) ────────────────────────────
create table if not exists public.eb_daily_rates (
  rate_date  date not null,
  purity_id  uuid not null references public.eb_purities(id) on delete restrict,
  rate_per_g numeric(12,2) not null check (rate_per_g > 0 and rate_per_g < 10000000),
  set_by     uuid references auth.users(id) on delete set null,
  set_by_name text,
  set_at     timestamptz not null default now(),
  primary key (rate_date, purity_id)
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
      values (public.eb_today(), v_pid, v_rate, auth.uid(), public.eb_staff_name(), now())
      on conflict (rate_date, purity_id) do update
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

-- First owner: when Ease Bill has no staff yet, the store's admin/superadmin
-- may claim the Owner role once. After that, only the owner adds staff.
create or replace function public.eb_claim_owner(p_name text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Please sign in'; end if;
  if exists (select 1 from public.eb_staff) then raise exception 'Ease Bill already has an owner'; end if;
  if not exists (select 1 from public.profiles where id = auth.uid() and role in ('admin','superadmin')
                 and coalesce(is_blocked,false) = false) then
    raise exception 'Only the shop''s store admin can set up Ease Bill';
  end if;
  insert into public.eb_staff(user_id, name, role) values (auth.uid(), trim(p_name), 'owner');
  perform public.eb_log('owner.claimed', jsonb_build_object('name', trim(p_name)));
end $$;

create or replace function public.eb_has_owner() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.eb_staff where role = 'owner')
$$;

-- ── Row level security ──────────────────────────────────────────────
alter table public.eb_staff        enable row level security;
alter table public.eb_purities     enable row level security;
alter table public.eb_daily_rates  enable row level security;
alter table public.eb_activity_log enable row level security;

drop policy if exists eb_staff_read on public.eb_staff;
create policy eb_staff_read on public.eb_staff for select to authenticated
  using (user_id = auth.uid() or public.eb_role() = 'owner');

drop policy if exists eb_purities_read on public.eb_purities;
create policy eb_purities_read on public.eb_purities for select to authenticated
  using (public.eb_role() is not null);

drop policy if exists eb_rates_read on public.eb_daily_rates;
create policy eb_rates_read on public.eb_daily_rates for select to authenticated
  using (public.eb_role() is not null);

drop policy if exists eb_log_read on public.eb_activity_log;
create policy eb_log_read on public.eb_activity_log for select to authenticated
  using (public.eb_role() in ('owner','manager'));

-- Writes happen only through the functions above (or the server's service key).
revoke all on public.eb_staff, public.eb_purities, public.eb_daily_rates, public.eb_activity_log from anon;
revoke insert, update, delete on public.eb_staff, public.eb_purities, public.eb_daily_rates, public.eb_activity_log from authenticated;
grant select on public.eb_staff, public.eb_purities, public.eb_daily_rates, public.eb_activity_log to authenticated;
grant all on public.eb_staff, public.eb_purities, public.eb_daily_rates, public.eb_activity_log to service_role;
grant usage, select on sequence public.eb_activity_log_id_seq to service_role;
revoke all on function public.eb_save_rates(jsonb), public.eb_add_purity(text,text,text,numeric),
  public.eb_claim_owner(text) from public, anon;
grant execute on function public.eb_save_rates(jsonb), public.eb_add_purity(text,text,text,numeric),
  public.eb_claim_owner(text), public.eb_has_owner(), public.eb_role(), public.eb_today() to authenticated;
