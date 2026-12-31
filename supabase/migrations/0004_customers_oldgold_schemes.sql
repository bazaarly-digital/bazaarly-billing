-- Ease Bill · step 4: customers, loyalty points, dues (khata), old gold vouchers, gold savings schemes.
-- Every rule is checked here, not only on screen. Safe to run more than once.

-- ── Settings for this step ──────────────────────────────────────────
alter table public.eb_shop add column if not exists og_deduction_pct numeric(5,2) not null default 0 check (og_deduction_pct between 0 and 50);
alter table public.eb_shop add column if not exists points_per_100 numeric(8,2) not null default 0 check (points_per_100 >= 0);  -- 0 = points off
alter table public.eb_shop add column if not exists point_value numeric(8,2) not null default 1 check (point_value > 0);
alter table public.eb_shop add column if not exists points_min_redeem int not null default 0 check (points_min_redeem >= 0);
alter table public.eb_shop add column if not exists tiers jsonb not null default '[]'::jsonb;  -- [{name, min_spend}] on 12-month spend

-- Running numbers (OG per financial year, GS for schemes)
create table if not exists public.eb_counters (
  shop_id uuid not null default public.eb_shop_id() references public.eb_shop(id) on delete restrict,
  name text not null, next_no int not null default 1 check (next_no > 0),
  primary key (shop_id, name));
create or replace function public.eb_next_no(p_name text) returns int
language plpgsql security definer set search_path = public as $$
declare v int;
begin
  insert into public.eb_counters(name) values (p_name) on conflict do nothing;
  update public.eb_counters set next_no = next_no + 1 where name = p_name returning next_no - 1 into v;
  return v;
end $$;
revoke all on function public.eb_next_no(text) from public, anon, authenticated;

-- ── Customers ───────────────────────────────────────────────────────
create table if not exists public.eb_customers (
  shop_id     uuid not null default public.eb_shop_id() references public.eb_shop(id) on delete restrict,
  id         uuid primary key default gen_random_uuid(),
  phone      text not null check (phone ~ '^[6-9][0-9]{9}$'),
  name       text,
  address    text,
  pan        text check (pan is null or pan ~ '^[A-Z]{5}[0-9]{4}[A-Z]$'),
  gstin      text check (gstin is null or gstin ~ '^[0-9]{2}[A-Z0-9]{13}$'),
  state_code text check (state_code is null or state_code ~ '^[0-9]{2}$'),
  birthday   date,
  notes      text,
  created_at timestamptz not null default now(),
  created_by_name text,
  updated_at timestamptz not null default now()
);

create table if not exists public.eb_points (
  shop_id     uuid not null default public.eb_shop_id() references public.eb_shop(id) on delete restrict,
  id          bigserial primary key,
  customer_id uuid not null references public.eb_customers(id) on delete restrict,
  bill_id     uuid references public.eb_bills(id) on delete restrict,
  change      int not null check (change <> 0),
  reason      text not null,
  by_name     text,
  at          timestamptz not null default now()
);
create index if not exists eb_points_cust on public.eb_points(customer_id);

create table if not exists public.eb_due_payments (
  shop_id     uuid not null default public.eb_shop_id() references public.eb_shop(id) on delete restrict,
  branch_id   uuid default public.eb_branch_id() references public.eb_branches(id),   -- the branch where it happened
  id          bigserial primary key,
  customer_id uuid not null references public.eb_customers(id) on delete restrict,
  amount      numeric(14,2) not null check (amount > 0),
  method      text not null check (method in ('cash','upi','card')),
  ref         text,
  at          timestamptz not null default now(),
  by_name     text
);

alter table public.eb_bills add column if not exists customer_id uuid references public.eb_customers(id) on delete restrict;
alter table public.eb_bills add column if not exists points_earned int not null default 0;
create index if not exists eb_bills_cust on public.eb_bills(customer_id);

-- ── Old gold vouchers ───────────────────────────────────────────────
create table if not exists public.eb_old_gold (
  shop_id     uuid not null default public.eb_shop_id() references public.eb_shop(id) on delete restrict,
  branch_id   uuid default public.eb_branch_id() references public.eb_branches(id),   -- the branch where it happened
  id            uuid primary key default gen_random_uuid(),
  voucher_no    text not null,
  customer_id   uuid not null references public.eb_customers(id) on delete restrict,
  metal         text not null check (metal in ('gold','silver')),
  rate_per_g    numeric(12,2) not null,           -- the day's pure (base) rate
  deduction_pct numeric(5,2) not null default 0,
  less_amount   numeric(12,2) not null default 0,
  round_to      int not null default 1 check (round_to in (1,10,50,100)),
  computed_value numeric(14,2) not null,
  value         numeric(14,2) not null check (value > 0),
  used          numeric(14,2) not null default 0,
  paid_out      numeric(14,2) not null default 0,
  status        text not null default 'open' check (status in ('open','closed','cancelled')),
  cancel_reason text,
  notes         text,
  created_at    timestamptz not null default now(),
  created_by_name text,
  check (used >= 0 and paid_out >= 0 and used + paid_out <= value)
);
create table if not exists public.eb_old_gold_lines (
  shop_id     uuid not null default public.eb_shop_id() references public.eb_shop(id) on delete restrict,
  id         bigserial primary key,
  voucher_id uuid not null references public.eb_old_gold(id) on delete restrict,
  line_no    int not null,
  item       text not null,
  gross_g    numeric(10,3) not null, stone_g numeric(10,3) not null default 0, less_g numeric(10,3) not null default 0,
  net_g      numeric(10,3) not null,
  purity     text,
  touch_pct  numeric(5,2) not null,
  fine_g     numeric(10,3) not null,
  value      numeric(14,2) not null
);
create table if not exists public.eb_old_gold_payouts (
  shop_id     uuid not null default public.eb_shop_id() references public.eb_shop(id) on delete restrict,
  branch_id   uuid default public.eb_branch_id() references public.eb_branches(id),   -- the branch where it happened
  id         bigserial primary key,
  voucher_id uuid not null references public.eb_old_gold(id) on delete restrict,
  amount     numeric(14,2) not null check (amount > 0),
  method     text not null check (method in ('cash','upi','bank')),
  ref        text,
  at         timestamptz not null default now(),
  by_name    text
);

-- ── Gold savings schemes ────────────────────────────────────────────
create table if not exists public.eb_scheme_plans (
  shop_id     uuid not null default public.eb_shop_id() references public.eb_shop(id) on delete restrict,
  id             uuid primary key default gen_random_uuid(),
  name           text not null,
  monthly_amount numeric(12,2) not null check (monthly_amount > 0),
  months         int not null check (months between 1 and 60),
  bonus_type     text not null default 'none' check (bonus_type in ('none','instalments','fixed')),
  bonus_value    numeric(12,2) not null default 0 check (bonus_value >= 0),
  active         boolean not null default true,
  created_at     timestamptz not null default now()
);
create table if not exists public.eb_schemes (
  shop_id     uuid not null default public.eb_shop_id() references public.eb_shop(id) on delete restrict,
  id             uuid primary key default gen_random_uuid(),
  scheme_no      text not null,
  plan_id        uuid not null references public.eb_scheme_plans(id) on delete restrict,
  plan_name      text not null,
  customer_id    uuid not null references public.eb_customers(id) on delete restrict,
  joined_on      date not null,
  monthly_amount numeric(12,2) not null,   -- copied from the plan when joining:
  months         int not null,             -- later plan changes don't touch running schemes
  bonus_type     text not null,
  bonus_value    numeric(12,2) not null,
  status         text not null default 'running' check (status in ('running','ready','closed')),
  bonus_given    numeric(12,2) not null default 0,
  used           numeric(14,2) not null default 0 check (used >= 0),
  closed_early   boolean not null default false,
  close_reason   text,
  created_by_name text
);
create table if not exists public.eb_scheme_payments (
  shop_id     uuid not null default public.eb_shop_id() references public.eb_shop(id) on delete restrict,
  branch_id   uuid default public.eb_branch_id() references public.eb_branches(id),   -- the branch where it happened
  id          bigserial primary key,
  scheme_id   uuid not null references public.eb_schemes(id) on delete restrict,
  instalments int not null check (instalments > 0),
  amount      numeric(12,2) not null check (amount > 0),
  method      text not null check (method in ('cash','upi','card')),
  ref         text,
  paid_at     timestamptz not null default now(),
  by_name     text
);
-- Numbers and mobiles are unique inside each shop
create unique index if not exists eb_customers_phone on public.eb_customers(shop_id, phone);
create unique index if not exists eb_old_gold_no on public.eb_old_gold(shop_id, voucher_no);
create unique index if not exists eb_scheme_plans_name on public.eb_scheme_plans(shop_id, name);
create unique index if not exists eb_schemes_no on public.eb_schemes(shop_id, scheme_no);


-- Bill payments can now also be old gold, scheme, points or dues
alter table public.eb_bill_payments drop constraint if exists eb_bill_payments_method_check;
alter table public.eb_bill_payments add constraint eb_bill_payments_method_check
  check (method in ('cash','upi','card','old_gold','scheme','points','dues'));
alter table public.eb_bill_payments add column if not exists voucher_id uuid references public.eb_old_gold(id) on delete restrict;
alter table public.eb_bill_payments add column if not exists scheme_id uuid references public.eb_schemes(id) on delete restrict;
alter table public.eb_bill_payments add column if not exists points int;

-- ── Balances ────────────────────────────────────────────────────────
create or replace function public.eb_points_balance(p_customer uuid) returns int
language sql stable security definer set search_path = public as $$
  select coalesce(sum(change), 0)::int from public.eb_points where customer_id = p_customer $$;

-- Dues are for the whole shop: given at one branch, collected at any. Runs as the database owner
-- (bills of every branch), so it names the shop itself.
create or replace function public.eb_dues_balance(p_customer uuid) returns numeric
language sql stable security definer set search_path = public as $$
  select coalesce((select sum(p.amount) from public.eb_bill_payments p join public.eb_bills b on b.id = p.bill_id
                    where b.shop_id = public.eb_shop_id() and b.customer_id = p_customer and b.status = 'completed' and p.method = 'dues'), 0)
       - coalesce((select sum(amount) from public.eb_due_payments where shop_id = public.eb_shop_id() and customer_id = p_customer), 0) $$;

create or replace function public.eb_scheme_paid(p_scheme uuid, out paid numeric, out count int)
language sql stable security definer set search_path = public as $$
  select coalesce(sum(amount), 0), coalesce(sum(instalments), 0)::int from public.eb_scheme_payments where scheme_id = p_scheme $$;

-- One row per customer with the figures the screens need, across every branch of the shop.
-- Runs as the database owner, so it is limited to the reader's shop here.
drop view if exists public.eb_customer_summary;
create view public.eb_customer_summary as
select c.*,
  (select count(*) from public.eb_bills b where b.customer_id = c.id and b.status = 'completed')::int as visits,
  (select coalesce(sum(total), 0) from public.eb_bills b where b.customer_id = c.id and b.status = 'completed' and b.bill_date > current_date - 365) as spent_12m,
  (select coalesce(sum(total), 0) from public.eb_bills b where b.customer_id = c.id and b.status = 'completed') as spent_all,
  (select max(bill_date) from public.eb_bills b where b.customer_id = c.id and b.status = 'completed') as last_visit,
  (select coalesce(sum(change), 0) from public.eb_points p where p.customer_id = c.id)::int as points,
  coalesce((select sum(p.amount) from public.eb_bill_payments p join public.eb_bills b on b.id = p.bill_id
             where b.customer_id = c.id and b.status = 'completed' and p.method = 'dues'), 0)
   - coalesce((select sum(amount) from public.eb_due_payments d where d.customer_id = c.id), 0) as dues,
  (select coalesce(sum(value - used - paid_out), 0) from public.eb_old_gold o where o.customer_id = c.id and o.status = 'open') as old_gold_open
from public.eb_customers c
where c.shop_id = public.eb_shop_id() and public.eb_role() is not null;

-- ── Customers: save ─────────────────────────────────────────────────
-- Used by the bill and the old gold / scheme forms. Fills in what is given, keeps what is not.
create or replace function public.eb_customer_upsert(p_phone text, p_name text, p_extra jsonb default '{}'::jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_phone text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
begin
  if v_phone !~ '^[6-9][0-9]{9}$' then raise exception 'Customer mobile must be 10 digits'; end if;
  insert into public.eb_customers(phone, name, address, pan, gstin, state_code, created_by_name)
  values (v_phone, nullif(trim(p_name), ''), public.eb_j_text(p_extra, 'address'), upper(public.eb_j_text(p_extra, 'pan')),
          upper(public.eb_j_text(p_extra, 'gstin')), public.eb_j_text(p_extra, 'state_code'), public.eb_staff_name())
  on conflict (shop_id, phone) do update set
    name = coalesce(nullif(trim(p_name), ''), eb_customers.name),
    address = coalesce(public.eb_j_text(p_extra, 'address'), eb_customers.address),
    pan = coalesce(upper(public.eb_j_text(p_extra, 'pan')), eb_customers.pan),
    gstin = coalesce(upper(public.eb_j_text(p_extra, 'gstin')), eb_customers.gstin),
    state_code = coalesce(public.eb_j_text(p_extra, 'state_code'), eb_customers.state_code),
    updated_at = now()
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public.eb_customer_upsert(text, text, jsonb) from public, anon, authenticated;

-- The customer page's Edit form (any staff; the change is logged)
create or replace function public.eb_save_customer(p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_old jsonb; v_new jsonb; v_id uuid := nullif(p->>'id', '')::uuid; v_phone text := regexp_replace(coalesce(p->>'phone', ''), '\D', '', 'g');
begin
  if public.eb_role() is null then raise exception 'Please sign in as Ease Bill staff'; end if;
  if v_phone !~ '^[6-9][0-9]{9}$' then raise exception 'Mobile must be 10 digits'; end if;
  if public.eb_j_text(p, 'name') is null then raise exception 'Enter the customer''s name'; end if;
  if v_id is null then
    if exists (select 1 from public.eb_customers where phone = v_phone) then raise exception 'A customer with mobile % already exists', v_phone; end if;
    insert into public.eb_customers(phone, name, created_by_name) values (v_phone, public.eb_j_text(p, 'name'), public.eb_staff_name()) returning id into v_id;
    perform public.eb_log('customer.added', jsonb_build_object('customer_id', v_id, 'name', public.eb_j_text(p, 'name')));
  end if;
  select to_jsonb(c) into v_old from public.eb_customers c where id = v_id;
  if v_old is null then raise exception 'Customer not found'; end if;
  update public.eb_customers set phone = v_phone, name = public.eb_j_text(p, 'name'), address = public.eb_j_text(p, 'address'),
    pan = upper(public.eb_j_text(p, 'pan')), gstin = upper(public.eb_j_text(p, 'gstin')), state_code = public.eb_j_text(p, 'state_code'),
    birthday = nullif(p->>'birthday', '')::date, notes = public.eb_j_text(p, 'notes'), updated_at = now()
  where id = v_id;
  select to_jsonb(c) into v_new from public.eb_customers c where id = v_id;
  if (select count(*) from jsonb_object_keys(v_new) k where k not in ('updated_at','created_at') and v_old->k is distinct from v_new->k) > 0 then
    perform public.eb_log('customer.changed', jsonb_build_object('customer_id', v_id, 'name', v_new->>'name', 'changes',
      (select jsonb_object_agg(k, jsonb_build_object('old', v_old->k, 'new', v_new->k)) from jsonb_object_keys(v_new) k
        where k not in ('updated_at','created_at') and v_old->k is distinct from v_new->k)));
  end if;
  return v_id;
exception when unique_violation then raise exception 'Another customer already has mobile %', v_phone;
end $$;

-- Owner adds or takes away points by hand, with a reason
create or replace function public.eb_adjust_points(p_customer uuid, p_change int, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if public.eb_role() is distinct from 'owner' then raise exception 'Only the owner can adjust points'; end if;
  if coalesce(p_change, 0) = 0 then raise exception 'Enter the points to add or take away'; end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'Give a reason'; end if;
  perform 1 from public.eb_customers where id = p_customer for update;
  if not found then raise exception 'Customer not found'; end if;
  if public.eb_points_balance(p_customer) + p_change < 0 then raise exception 'The customer has only % points', public.eb_points_balance(p_customer); end if;
  insert into public.eb_points(customer_id, change, reason, by_name) values (p_customer, p_change, trim(p_reason), public.eb_staff_name());
  perform public.eb_log('points.adjusted', jsonb_build_object('customer_id', p_customer, 'change', p_change, 'reason', trim(p_reason)));
end $$;

-- Customer pays off dues (any staff)
create or replace function public.eb_collect_dues(p_customer uuid, p_amount numeric, p_method text, p_ref text) returns bigint
language plpgsql security definer set search_path = public as $$
declare v_due numeric; v_id bigint;
begin
  perform public.eb_need_branch();
  if public.eb_role() is null then raise exception 'Please sign in as Ease Bill staff'; end if;
  perform 1 from public.eb_customers where id = p_customer for update;
  if not found then raise exception 'Customer not found'; end if;
  v_due := public.eb_dues_balance(p_customer);
  if coalesce(p_amount, 0) <= 0 then raise exception 'Enter the amount'; end if;
  if p_amount > v_due then raise exception 'The customer owes only ₹%', v_due; end if;
  if p_method = 'cash' and p_amount >= 200000 then raise exception 'Cash of ₹2,00,000 or more at once is not allowed by law'; end if;
  insert into public.eb_due_payments(customer_id, amount, method, ref, by_name)
  values (p_customer, round(p_amount, 2), p_method, nullif(trim(p_ref), ''), public.eb_staff_name()) returning id into v_id;
  perform public.eb_log('dues.collected', jsonb_build_object('customer_id', p_customer, 'amount', round(p_amount, 2), 'method', p_method, 'left', v_due - p_amount));
  return v_id;
end $$;

-- ── Old gold: value it and make a voucher ───────────────────────────
-- p = { phone, name, metal, deduction_pct, less_amount, round_to, agreed_value?, notes,
--       lines: [{ item, gross_g, stone_g, less_g, purity, touch_pct }] }
create or replace function public.eb_value_old_gold(p jsonb) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_metal text := coalesce(nullif(p->>'metal', ''), 'gold'); v_rate numeric; v_pur text;
  v_ded numeric := coalesce(nullif(p->>'deduction_pct', '')::numeric, (select og_deduction_pct from public.eb_shop where id = public.eb_shop_id()), 0);
  v_less numeric := coalesce(nullif(p->>'less_amount', '')::numeric, 0);
  v_round int := coalesce(nullif(p->>'round_to', '')::int, 1);
  l jsonb; n int := 0; v_lines jsonb := '[]'::jsonb; v_g numeric; v_s numeric; v_l numeric; v_net numeric; v_t numeric; v_fine numeric; v_val numeric;
  v_sum numeric := 0; v_fsum numeric := 0; v_nsum numeric := 0; v_after numeric; v_final numeric;
begin
  if public.eb_role() is null then raise exception 'Please sign in as Ease Bill staff'; end if;
  select public.eb_rate(pu.id), pu.code into v_rate, v_pur from public.eb_purities pu
   where pu.metal = v_metal and pu.is_base and pu.active order by pu.sort limit 1;
  if v_pur is null then raise exception 'No pure % purity is set up', v_metal; end if;
  if v_rate is null then raise exception 'Today''s % rate is not set. Set it on the Today''s rates page first.', v_pur; end if;
  if v_ded < 0 or v_ded > 50 then raise exception 'Deduction must be between 0 and 50%%'; end if;
  if v_less < 0 then raise exception 'Less ₹ cannot be negative'; end if;
  if v_round not in (1,10,50,100) then raise exception 'Round to must be 1, 10, 50 or 100'; end if;
  if jsonb_typeof(p->'lines') <> 'array' or jsonb_array_length(p->'lines') = 0 then raise exception 'Add at least one piece'; end if;
  for l in select * from jsonb_array_elements(p->'lines') loop
    n := n + 1;
    v_g := coalesce(nullif(l->>'gross_g', '')::numeric, 0); v_s := coalesce(nullif(l->>'stone_g', '')::numeric, 0); v_l := coalesce(nullif(l->>'less_g', '')::numeric, 0);
    v_t := nullif(l->>'touch_pct', '')::numeric;
    if v_g <= 0 then raise exception 'Piece %: enter the gross weight', n; end if;
    if v_s < 0 or v_l < 0 then raise exception 'Piece %: weights cannot be negative', n; end if;
    v_net := round(v_g - v_s - v_l, 3);
    if v_net <= 0 then raise exception 'Piece %: net weight must be more than 0', n; end if;
    if v_t is null or v_t <= 0 or v_t > 100 then raise exception 'Piece %: touch %% must be between 0 and 100', n; end if;
    v_fine := round(v_net * v_t / 100, 3);
    v_val := round(v_fine * v_rate, 2);
    v_lines := v_lines || jsonb_build_object('line_no', n, 'item', coalesce(nullif(trim(l->>'item'), ''), 'Old ' || v_metal), 'gross_g', v_g, 'stone_g', v_s,
      'less_g', v_l, 'net_g', v_net, 'purity', nullif(trim(l->>'purity'), ''), 'touch_pct', v_t, 'fine_g', v_fine, 'value', v_val);
    v_sum := v_sum + v_val; v_fsum := v_fsum + v_fine; v_nsum := v_nsum + v_net;
  end loop;
  v_after := v_sum * (1 - v_ded / 100) - v_less;
  v_final := greatest(floor(v_after / v_round) * v_round, 0);
  return jsonb_build_object('metal', v_metal, 'purity', v_pur, 'rate_per_g', v_rate, 'deduction_pct', v_ded, 'less_amount', v_less, 'round_to', v_round,
    'lines', v_lines, 'net_g', v_nsum, 'fine_g', v_fsum, 'gross_value', v_sum, 'deduction', round(v_sum * v_ded / 100, 2), 'computed_value', v_final);
end $$;

create or replace function public.eb_take_old_gold(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v jsonb := public.eb_value_old_gold(p); v_cust uuid; v_val numeric; v_agreed numeric := nullif(p->>'agreed_value', '')::numeric;
  v_no text; v_id uuid; l jsonb;
begin
  perform public.eb_need_branch();
  if public.eb_j_text(p, 'name') is null then raise exception 'Enter the customer''s name'; end if;
  v_cust := public.eb_customer_upsert(p->>'phone', p->>'name');
  v_val := coalesce(round(v_agreed, 2), (v->>'computed_value')::numeric);
  if v_val <= 0 then raise exception 'The value must be more than ₹0'; end if;
  if v_val > (v->>'computed_value')::numeric and public.eb_role() = 'cashier' then
    raise exception 'Only the owner or a manager can agree a value above ₹%', (v->>'computed_value')::numeric;
  end if;
  v_no := 'OG/' || public.eb_fy(public.eb_today()) || '/' || lpad(public.eb_next_no('og/' || public.eb_fy(public.eb_today()))::text, 4, '0');
  insert into public.eb_old_gold(voucher_no, customer_id, metal, rate_per_g, deduction_pct, less_amount, round_to, computed_value, value, notes, created_by_name)
  values (v_no, v_cust, v->>'metal', (v->>'rate_per_g')::numeric, (v->>'deduction_pct')::numeric, (v->>'less_amount')::numeric, (v->>'round_to')::int,
          (v->>'computed_value')::numeric, v_val, public.eb_j_text(p, 'notes'), public.eb_staff_name())
  returning id into v_id;
  for l in select * from jsonb_array_elements(v->'lines') loop
    insert into public.eb_old_gold_lines(voucher_id, line_no, item, gross_g, stone_g, less_g, net_g, purity, touch_pct, fine_g, value)
    values (v_id, (l->>'line_no')::int, l->>'item', (l->>'gross_g')::numeric, (l->>'stone_g')::numeric, (l->>'less_g')::numeric, (l->>'net_g')::numeric,
            l->>'purity', (l->>'touch_pct')::numeric, (l->>'fine_g')::numeric, (l->>'value')::numeric);
  end loop;
  perform public.eb_log('old_gold.taken', jsonb_build_object('voucher_id', v_id, 'voucher_no', v_no, 'customer_id', v_cust, 'fine_g', v->'fine_g',
    'computed', v->'computed_value', 'value', v_val));
  return jsonb_build_object('id', v_id, 'voucher_no', v_no, 'value', v_val, 'customer_id', v_cust);
end $$;

create or replace function public.eb_old_gold_payout(p_id uuid, p_amount numeric, p_method text, p_ref text) returns void
language plpgsql security definer set search_path = public as $$
declare v public.eb_old_gold; v_left numeric;
begin
  perform public.eb_need_branch();
  if coalesce(public.eb_role(), '') not in ('owner','manager') then raise exception 'Only the owner or a manager can pay out old gold'; end if;
  select * into v from public.eb_old_gold where id = p_id for update;
  if v.id is null or v.status <> 'open' then raise exception 'Voucher not found or not open'; end if;
  v_left := v.value - v.used - v.paid_out;
  if coalesce(p_amount, 0) <= 0 or p_amount > v_left then raise exception 'Pay out between ₹1 and ₹%', v_left; end if;
  if p_method = 'cash' and p_amount >= 200000 then raise exception 'Cash of ₹2,00,000 or more at once is not allowed by law'; end if;
  insert into public.eb_old_gold_payouts(voucher_id, amount, method, ref, by_name) values (p_id, round(p_amount, 2), p_method, nullif(trim(p_ref), ''), public.eb_staff_name());
  update public.eb_old_gold set paid_out = paid_out + round(p_amount, 2), status = case when value - used - paid_out - round(p_amount, 2) = 0 then 'closed' else 'open' end where id = p_id;
  perform public.eb_log('old_gold.paid_out', jsonb_build_object('voucher_id', p_id, 'voucher_no', v.voucher_no, 'amount', round(p_amount, 2), 'method', p_method));
end $$;

create or replace function public.eb_cancel_old_gold(p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare v public.eb_old_gold;
begin
  if coalesce(public.eb_role(), '') not in ('owner','manager') then raise exception 'Only the owner or a manager can cancel a voucher'; end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'Give a reason'; end if;
  select * into v from public.eb_old_gold where id = p_id for update;
  if v.id is null or v.status <> 'open' then raise exception 'Voucher not found or not open'; end if;
  if v.used > 0 or v.paid_out > 0 then raise exception 'This voucher has already been used or paid out'; end if;
  update public.eb_old_gold set status = 'cancelled', cancel_reason = trim(p_reason) where id = p_id;
  perform public.eb_log('old_gold.cancelled', jsonb_build_object('voucher_id', p_id, 'voucher_no', v.voucher_no, 'reason', trim(p_reason)));
end $$;

-- ── Schemes ─────────────────────────────────────────────────────────
create or replace function public.eb_save_plan(p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid := nullif(p->>'id', '')::uuid; v_bt text := coalesce(nullif(p->>'bonus_type', ''), 'none');
  v_old jsonb; v_new jsonb;
begin
  if public.eb_role() is distinct from 'owner' then raise exception 'Only the owner can set up scheme plans'; end if;
  if public.eb_j_text(p, 'name') is null then raise exception 'Give the plan a name'; end if;
  if v_bt not in ('none','instalments','fixed') then raise exception 'Bonus type is not valid'; end if;
  if v_id is null then
    insert into public.eb_scheme_plans(name, monthly_amount, months, bonus_type, bonus_value, active)
    values (public.eb_j_text(p, 'name'), public.eb_j_num(p, 'monthly_amount'), (p->>'months')::int, v_bt, coalesce(public.eb_j_num(p, 'bonus_value'), 0), coalesce((p->>'active')::boolean, true))
    returning id into v_id;
    select to_jsonb(x) into v_new from public.eb_scheme_plans x where id = v_id;
    perform public.eb_log('plan.added', jsonb_build_object('plan', v_new));
  else
    select to_jsonb(x) into v_old from public.eb_scheme_plans x where id = v_id;
    if v_old is null then raise exception 'Plan not found'; end if;
    update public.eb_scheme_plans set name = public.eb_j_text(p, 'name'), monthly_amount = public.eb_j_num(p, 'monthly_amount'), months = (p->>'months')::int,
      bonus_type = v_bt, bonus_value = coalesce(public.eb_j_num(p, 'bonus_value'), 0), active = coalesce((p->>'active')::boolean, true) where id = v_id;
    select to_jsonb(x) into v_new from public.eb_scheme_plans x where id = v_id;
    perform public.eb_log('plan.changed', jsonb_build_object('name', v_new->>'name', 'changes',
      (select coalesce(jsonb_object_agg(k, jsonb_build_object('old', v_old->k, 'new', v_new->k)), '{}') from jsonb_object_keys(v_new) k where v_old->k is distinct from v_new->k)));
  end if;
  return v_id;
exception
  when unique_violation then raise exception 'A plan with that name already exists';
  when check_violation or not_null_violation then raise exception 'Check the monthly amount (more than ₹0) and months (1 to 60)';
end $$;

-- Mark a scheme ready once every instalment is paid, and add the shop's bonus
create or replace function public.eb_scheme_settle(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare s public.eb_schemes; v_cnt int;
begin
  select * into s from public.eb_schemes where id = p_id;
  select count into v_cnt from public.eb_scheme_paid(p_id);
  if s.status = 'running' and v_cnt >= s.months then
    update public.eb_schemes set status = 'ready',
      bonus_given = case s.bonus_type when 'instalments' then round(s.monthly_amount * s.bonus_value, 2) when 'fixed' then s.bonus_value else 0 end
    where id = p_id;
    perform public.eb_log('scheme.ready', jsonb_build_object('scheme_id', p_id, 'scheme_no', s.scheme_no));
  end if;
end $$;
revoke all on function public.eb_scheme_settle(uuid) from public, anon, authenticated;

create or replace function public.eb_pay_scheme(p_id uuid, p_instalments int, p_method text, p_ref text) returns bigint
language plpgsql security definer set search_path = public as $$
declare s public.eb_schemes; v_cnt int; v_amt numeric; v_pid bigint;
begin
  perform public.eb_need_branch();
  if public.eb_role() is null then raise exception 'Please sign in as Ease Bill staff'; end if;
  if p_method not in ('cash','upi','card') then raise exception 'Payment must be cash, UPI or card'; end if;
  select * into s from public.eb_schemes where id = p_id for update;
  if s.id is null then raise exception 'Scheme not found'; end if;
  if s.status <> 'running' then raise exception 'Scheme % is not running', s.scheme_no; end if;
  select count into v_cnt from public.eb_scheme_paid(p_id);
  if coalesce(p_instalments, 0) < 1 or v_cnt + p_instalments > s.months then raise exception 'Only % instalment(s) are left', s.months - v_cnt; end if;
  v_amt := s.monthly_amount * p_instalments;
  if p_method = 'cash' and v_amt >= 200000 then raise exception 'Cash of ₹2,00,000 or more at once is not allowed by law'; end if;
  insert into public.eb_scheme_payments(scheme_id, instalments, amount, method, ref, by_name)
  values (p_id, p_instalments, v_amt, p_method, nullif(trim(p_ref), ''), public.eb_staff_name()) returning id into v_pid;
  perform public.eb_log('scheme.paid', jsonb_build_object('scheme_id', p_id, 'scheme_no', s.scheme_no, 'instalments', p_instalments, 'amount', v_amt, 'method', p_method));
  perform public.eb_scheme_settle(p_id);
  return v_pid;
end $$;

-- p = { phone, name, plan_id, method, ref }  — joining takes the first instalment
create or replace function public.eb_join_scheme(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare pl public.eb_scheme_plans; v_cust uuid; v_id uuid; v_no text; v_pid bigint;
begin
  perform public.eb_need_branch();
  if public.eb_role() is null then raise exception 'Please sign in as Ease Bill staff'; end if;
  if public.eb_j_text(p, 'name') is null then raise exception 'Enter the customer''s name'; end if;
  select * into pl from public.eb_scheme_plans where id = nullif(p->>'plan_id', '')::uuid;
  if pl.id is null or not pl.active then raise exception 'Pick a plan'; end if;
  v_cust := public.eb_customer_upsert(p->>'phone', p->>'name');
  v_no := 'GS-' || lpad(public.eb_next_no('gs')::text, 4, '0');
  insert into public.eb_schemes(scheme_no, plan_id, plan_name, customer_id, joined_on, monthly_amount, months, bonus_type, bonus_value, created_by_name)
  values (v_no, pl.id, pl.name, v_cust, public.eb_today(), pl.monthly_amount, pl.months, pl.bonus_type, pl.bonus_value, public.eb_staff_name())
  returning id into v_id;
  perform public.eb_log('scheme.joined', jsonb_build_object('scheme_id', v_id, 'scheme_no', v_no, 'plan', pl.name, 'customer_id', v_cust));
  v_pid := public.eb_pay_scheme(v_id, 1, coalesce(nullif(p->>'method', ''), 'cash'), p->>'ref');
  return jsonb_build_object('id', v_id, 'scheme_no', v_no, 'payment_id', v_pid);
end $$;

create or replace function public.eb_close_scheme_early(p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare s public.eb_schemes;
begin
  if coalesce(public.eb_role(), '') not in ('owner','manager') then raise exception 'Only the owner or a manager can close a scheme early'; end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'Give a reason'; end if;
  select * into s from public.eb_schemes where id = p_id for update;
  if s.id is null or s.status <> 'running' then raise exception 'Scheme not found or not running'; end if;
  update public.eb_schemes set status = 'ready', bonus_given = 0, closed_early = true, close_reason = trim(p_reason) where id = p_id;
  perform public.eb_log('scheme.closed_early', jsonb_build_object('scheme_id', p_id, 'scheme_no', s.scheme_no, 'reason', trim(p_reason)));
end $$;

-- ── Make the bill (replaces step 3's version) ───────────────────────
-- Adds: customer saved by mobile, old gold / scheme / points / dues as payments, points earned.
create or replace function public.eb_create_bill(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_q jsonb; v_t jsonb; v_total numeric; v_paid numeric := 0; v_cash numeric := 0; pay jsonb; l jsonb; v_amt numeric;
  v_fy text := public.eb_fy(public.eb_today()); v_seq int; v_no text; v_id uuid; v_shop public.eb_shop; v_role text := public.eb_role();
  c jsonb := coalesce(p->'customer', '{}'::jsonb);
  v_name text := nullif(trim(c->>'name'), ''); v_phone text := nullif(regexp_replace(coalesce(c->>'phone',''), '\D', '', 'g'), '');
  v_pan text := upper(nullif(trim(c->>'pan'), '')); v_gstin text := upper(nullif(trim(c->>'gstin'), ''));
  v_cust uuid; v_og public.eb_old_gold; v_sc public.eb_schemes; v_sp record; v_pts int; v_pts_used int := 0; v_pts_amt numeric := 0; v_earn int := 0;
  v_pays jsonb := '[]'::jsonb;
begin
  perform public.eb_need_branch();
  select * into v_shop from public.eb_shop where id = public.eb_shop_id();
  v_shop := public.eb_apply_branch(v_shop);
  if v_shop.shop_name is null or v_shop.gstin is null or v_shop.state_code is null then
    raise exception 'Fill in the shop name, GSTIN and state in Settings before the first bill';
  end if;
  if v_phone is not null and v_phone !~ '^[6-9][0-9]{9}$' then raise exception 'Customer mobile must be 10 digits'; end if;
  if v_pan is not null and v_pan !~ '^[A-Z]{5}[0-9]{4}[A-Z]$' then raise exception 'PAN is not valid'; end if;
  if v_gstin is not null and v_gstin !~ '^[0-9]{2}[A-Z0-9]{13}$' then raise exception 'Customer GSTIN is not valid'; end if;

  v_q := public.eb_compute(p || jsonb_build_object('customer_state_code', coalesce(nullif(c->>'state_code',''), left(v_gstin, 2))), true);
  v_t := v_q->'totals'; v_total := (v_t->>'total')::numeric;
  if (p->>'expected_total')::numeric is distinct from v_total then
    raise exception 'The bill total changed to ₹% (rates or stock changed). Check the bill again.', v_total;
  end if;
  if v_phone is not null then
    v_cust := public.eb_customer_upsert(v_phone, v_name, jsonb_build_object('address', c->>'address', 'pan', v_pan, 'gstin', v_gstin, 'state_code', c->>'state_code'));
    perform 1 from public.eb_customers where id = v_cust for update;
  end if;

  -- Check every payment
  for pay in select * from jsonb_array_elements(coalesce(p->'payments', '[]'::jsonb)) loop
    v_amt := round(coalesce(nullif(pay->>'amount', '')::numeric, 0), 2);
    case pay->>'method'
      when 'cash', 'upi', 'card' then
        if v_amt <= 0 then continue; end if;
        if pay->>'method' = 'cash' then v_cash := v_cash + v_amt; end if;
      when 'old_gold' then
        if v_cust is null then raise exception 'Enter the customer''s mobile to use an old gold voucher'; end if;
        select * into v_og from public.eb_old_gold where id = nullif(pay->>'voucher_id', '')::uuid for update;
        if v_og.id is null or v_og.status <> 'open' then raise exception 'Old gold voucher is not open'; end if;
        if v_og.customer_id <> v_cust then raise exception 'Voucher % belongs to another customer', v_og.voucher_no; end if;
        if v_amt <= 0 or v_amt > v_og.value - v_og.used - v_og.paid_out then raise exception 'Voucher % has only ₹% left', v_og.voucher_no, v_og.value - v_og.used - v_og.paid_out; end if;
      when 'scheme' then
        if v_cust is null then raise exception 'Enter the customer''s mobile to use a scheme'; end if;
        select * into v_sc from public.eb_schemes where id = nullif(pay->>'scheme_id', '')::uuid for update;
        if v_sc.id is null or v_sc.status <> 'ready' then raise exception 'Scheme is not ready to use'; end if;
        if v_sc.customer_id <> v_cust then raise exception 'Scheme % belongs to another customer', v_sc.scheme_no; end if;
        select * into v_sp from public.eb_scheme_paid(v_sc.id);
        if v_amt <= 0 or v_amt > v_sp.paid + v_sc.bonus_given - v_sc.used then raise exception 'Scheme % has only ₹% left', v_sc.scheme_no, v_sp.paid + v_sc.bonus_given - v_sc.used; end if;
      when 'points' then
        if v_cust is null then raise exception 'Enter the customer''s mobile to use points'; end if;
        v_pts := coalesce(nullif(pay->>'points', '')::int, 0);
        if v_pts <= 0 then raise exception 'Enter the points to use'; end if;
        if v_pts < v_shop.points_min_redeem then raise exception 'At least % points are needed to use them', v_shop.points_min_redeem; end if;
        if v_pts + v_pts_used > public.eb_points_balance(v_cust) then raise exception 'The customer has only % points', public.eb_points_balance(v_cust); end if;
        if v_amt <> round(v_pts * v_shop.point_value, 2) then raise exception '% points are worth ₹%', v_pts, round(v_pts * v_shop.point_value, 2); end if;
        v_pts_used := v_pts_used + v_pts; v_pts_amt := v_pts_amt + v_amt;
      when 'dues' then
        if v_amt <= 0 then continue; end if;
        if coalesce(v_role, '') not in ('owner','manager') then raise exception 'Only the owner or a manager can leave an amount as dues'; end if;
        if v_cust is null or v_name is null then raise exception 'Dues need the customer''s name and mobile'; end if;
      else raise exception 'Unknown payment type';
    end case;
    v_paid := v_paid + v_amt;
    v_pays := v_pays || (pay || jsonb_build_object('amount', v_amt));
  end loop;
  if v_paid <> v_total then raise exception 'Payments add up to ₹% but the bill is ₹%', v_paid, v_total; end if;
  if v_cash >= 200000 then raise exception 'Cash of ₹2,00,000 or more on one bill is not allowed by law. Take the rest by UPI or card.'; end if;
  if v_total > 200000 and (v_name is null or v_pan is null) then
    raise exception 'For bills above ₹2,00,000 the customer''s name and PAN are needed';
  end if;

  insert into public.eb_bill_series(fy) values (v_fy) on conflict do nothing;
  update public.eb_bill_series set next_no = next_no + 1 where fy = v_fy returning next_no - 1 into v_seq;
  v_no := v_shop.bill_prefix || '/' || v_fy || '/' || lpad(v_seq::text, 5, '0');

  -- Points earned on the bill total less any points used; off when points_per_100 is 0
  if v_cust is not null and v_shop.points_per_100 > 0 then v_earn := floor((v_total - v_pts_amt) / 100 * v_shop.points_per_100); end if;

  insert into public.eb_bills(bill_no, fy, seq, bill_date, created_by, created_by_name, customer_id, customer_name, customer_phone, customer_address,
    customer_gstin, customer_pan, customer_state_code, inter_state, metal_value, va_value, making_value, stone_value, mrp_taxable,
    discount, taxable, cgst, sgst, igst, round_off, total, rates, points_earned)
  values (v_no, v_fy, v_seq, public.eb_today(), public.eb_uid(), public.eb_staff_name(), v_cust, v_name, v_phone, nullif(trim(c->>'address'), ''),
    v_gstin, v_pan, coalesce(nullif(c->>'state_code',''), left(v_gstin, 2), v_shop.state_code), (v_t->>'inter_state')::boolean,
    (v_t->>'metal_value')::numeric, (v_t->>'va_value')::numeric, (v_t->>'making_value')::numeric, (v_t->>'stone_value')::numeric,
    (v_t->>'mrp_taxable')::numeric, (v_t->>'discount')::numeric, (v_t->>'taxable')::numeric, (v_t->>'cgst')::numeric,
    (v_t->>'sgst')::numeric, (v_t->>'igst')::numeric, (v_t->>'round_off')::numeric, v_total, v_q->'rates', v_earn)
  returning id into v_id;

  for l in select * from jsonb_array_elements(v_q->'lines') loop
    insert into public.eb_bill_lines(bill_id, line_no, piece_id, tag, item_name, hsn, purity_code, pricing, gross_g, stone_g, net_g,
      rate_per_g, va_pct, va_g, va_value, making_type, making_input, making_value, stone_value, metal_value, mrp, huid, gst_pct,
      line_value, discount, taxable)
    values (v_id, (l->>'line_no')::int, (l->>'piece_id')::uuid, l->>'tag', l->>'item_name', l->>'hsn', l->>'purity_code', l->>'pricing',
      (l->>'gross_g')::numeric, (l->>'stone_g')::numeric, (l->>'net_g')::numeric, (l->>'rate_per_g')::numeric, (l->>'va_pct')::numeric,
      (l->>'va_g')::numeric, (l->>'va_value')::numeric, l->>'making_type', (l->>'making_input')::numeric, (l->>'making_value')::numeric,
      (l->>'stone_value')::numeric, (l->>'metal_value')::numeric, (l->>'mrp')::numeric, l->>'huid', (l->>'gst_pct')::numeric,
      (l->>'line_value')::numeric, (l->>'discount')::numeric, (l->>'taxable')::numeric);
    update public.eb_pieces set status = 'sold' where id = (l->>'piece_id')::uuid;
    if l->>'pricing' = 'weight' and ((l->>'va_pct')::numeric <> (l->>'item_va_pct')::numeric
        or (l->>'making_input')::numeric <> (l->>'item_making_value')::numeric or l->>'making_type' <> l->>'item_making_type') then
      perform public.eb_log('bill.price_changed', jsonb_build_object('bill_no', v_no, 'tag', l->>'tag',
        'va_pct', jsonb_build_object('old', l->'item_va_pct', 'new', l->'va_pct'),
        'making', jsonb_build_object('old', l->'item_making_value', 'new', l->'making_input')));
    end if;
  end loop;

  for pay in select * from jsonb_array_elements(v_pays) loop
    v_amt := (pay->>'amount')::numeric;
    insert into public.eb_bill_payments(bill_id, method, amount, received, ref, voucher_id, scheme_id, points)
    values (v_id, pay->>'method', v_amt, case when pay->>'method' = 'cash' then nullif(pay->>'received','')::numeric end,
      nullif(trim(pay->>'ref'), ''), nullif(pay->>'voucher_id', '')::uuid, nullif(pay->>'scheme_id', '')::uuid, nullif(pay->>'points', '')::int);
    if pay->>'method' = 'old_gold' then
      update public.eb_old_gold set used = used + v_amt, status = case when value - used - v_amt - paid_out = 0 then 'closed' else 'open' end
       where id = (pay->>'voucher_id')::uuid;
    elsif pay->>'method' = 'scheme' then
      update public.eb_schemes s set used = used + v_amt,
        status = case when (select paid from public.eb_scheme_paid(s.id)) + bonus_given - used - v_amt = 0 then 'closed' else 'ready' end
       where id = (pay->>'scheme_id')::uuid;
    elsif pay->>'method' = 'points' then
      insert into public.eb_points(customer_id, bill_id, change, reason, by_name) values (v_cust, v_id, -(pay->>'points')::int, 'Used on bill ' || v_no, public.eb_staff_name());
    end if;
  end loop;
  if v_earn > 0 then
    insert into public.eb_points(customer_id, bill_id, change, reason, by_name) values (v_cust, v_id, v_earn, 'Earned on bill ' || v_no, public.eb_staff_name());
  end if;

  perform public.eb_log('bill.created', jsonb_build_object('bill_id', v_id, 'bill_no', v_no, 'total', v_total, 'discount', v_t->'discount',
    'dues', (select coalesce(sum((x->>'amount')::numeric), 0) from jsonb_array_elements(v_pays) x where x->>'method' = 'dues')));
  return jsonb_build_object('id', v_id, 'bill_no', v_no, 'total', v_total, 'points_earned', v_earn);
end $$;

-- ── Delete a bill (replaces step 3's): also puts back old gold, scheme, points and dues ──
create or replace function public.eb_delete_bill(p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare b public.eb_bills; pay record;
begin
  if coalesce(public.eb_role(), '') not in ('owner','manager') then raise exception 'Only the owner or a manager can delete a bill'; end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'Give a reason'; end if;
  select * into b from public.eb_bills where id = p_id for update;
  if b.id is null or b.status <> 'completed' then raise exception 'Bill not found or already deleted'; end if;
  update public.eb_bills set status = 'deleted', delete_reason = trim(p_reason), deleted_by_name = public.eb_staff_name(), deleted_at = now() where id = p_id;
  -- Dues: if the customer has already paid some of this bill's dues, that money must be sorted out first
  if b.customer_id is not null and public.eb_dues_balance(b.customer_id) < 0 then
    raise exception 'The customer has already paid ₹% of this bill''s dues. Return that first, then delete the bill.', -public.eb_dues_balance(b.customer_id);
  end if;
  update public.eb_pieces set status = 'in_stock' where id in (select piece_id from public.eb_bill_lines where bill_id = p_id);
  for pay in select * from public.eb_bill_payments where bill_id = p_id loop
    if pay.method = 'old_gold' then
      update public.eb_old_gold set used = used - pay.amount, status = 'open' where id = pay.voucher_id;
    elsif pay.method = 'scheme' then
      update public.eb_schemes set used = used - pay.amount, status = 'ready' where id = pay.scheme_id;
    elsif pay.method = 'points' then
      insert into public.eb_points(customer_id, bill_id, change, reason, by_name) values (b.customer_id, p_id, pay.points, 'Bill ' || b.bill_no || ' deleted: points returned', public.eb_staff_name());
    end if;
  end loop;
  if b.points_earned > 0 then
    insert into public.eb_points(customer_id, bill_id, change, reason, by_name) values (b.customer_id, p_id, -b.points_earned, 'Bill ' || b.bill_no || ' deleted: points taken back', public.eb_staff_name());
  end if;
  perform public.eb_log('bill.deleted', jsonb_build_object('bill_id', p_id, 'bill_no', b.bill_no, 'reason', trim(p_reason)));
end $$;

-- ── Settings (replaces step 3's: adds old gold and points settings) ─
create or replace function public.eb_save_shop(p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare v_old jsonb; v_new jsonb; t jsonb;
begin
  if public.eb_role() is distinct from 'owner' then raise exception 'Only the owner can change settings'; end if;
  if p ? 'tiers' then
    if jsonb_typeof(p->'tiers') <> 'array' then raise exception 'Tiers are not valid'; end if;
    for t in select * from jsonb_array_elements(p->'tiers') loop
      if nullif(trim(t->>'name'), '') is null or (t->>'min_spend')::numeric < 0 then raise exception 'Each tier needs a name and a spend of ₹0 or more'; end if;
    end loop;
  end if;
  select to_jsonb(s) into v_old from public.eb_shop s where id = public.eb_shop_id();
  update public.eb_shop set shop_name = public.eb_j_text(p,'shop_name'), address = public.eb_j_text(p,'address'), phone = public.eb_j_text(p,'phone'),
    gstin = upper(public.eb_j_text(p,'gstin')), pan = upper(public.eb_j_text(p,'pan')), state_name = public.eb_j_text(p,'state_name'),
    state_code = public.eb_j_text(p,'state_code'), upi_id = public.eb_j_text(p,'upi_id'), terms = public.eb_j_text(p,'terms'),
    bill_prefix = coalesce(upper(public.eb_j_text(p,'bill_prefix')), 'GST'),
    cashier_discount_limit = coalesce(public.eb_j_num(p,'cashier_discount_limit'), 0),
    og_deduction_pct = coalesce(public.eb_j_num(p,'og_deduction_pct'), og_deduction_pct),
    points_per_100 = coalesce(public.eb_j_num(p,'points_per_100'), points_per_100),
    point_value = coalesce(public.eb_j_num(p,'point_value'), point_value),
    points_min_redeem = coalesce(public.eb_j_num(p,'points_min_redeem')::int, points_min_redeem),
    tiers = coalesce(p->'tiers', tiers),
    updated_at = now()
  where id = public.eb_shop_id();
  select to_jsonb(s) into v_new from public.eb_shop s where id = public.eb_shop_id();
  perform public.eb_log('settings.changed', jsonb_build_object('changes',
    (select coalesce(jsonb_object_agg(k, jsonb_build_object('old', v_old->k, 'new', v_new->k)), '{}')
       from jsonb_object_keys(v_new) k where k <> 'updated_at' and v_old->k is distinct from v_new->k)));
end $$;

-- ── Row level security ──────────────────────────────────────────────
do $$ declare t text; begin
  foreach t in array array['eb_counters','eb_customers','eb_points','eb_due_payments','eb_old_gold','eb_old_gold_lines','eb_old_gold_payouts',
                           'eb_scheme_plans','eb_schemes','eb_scheme_payments'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_read', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.eb_role() is not null)', t || '_read', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('revoke insert, update, delete, truncate on public.%I from authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;
revoke all on public.eb_customer_summary from anon;
grant select on public.eb_customer_summary to authenticated;
grant usage, select on all sequences in schema public to service_role;

-- Money records are never removed
create or replace function public.eb_no_delete() returns trigger language plpgsql as $$
begin raise exception '% records cannot be deleted', tg_table_name; end $$;
do $$ declare t text; begin
  foreach t in array array['eb_points','eb_due_payments','eb_old_gold','eb_old_gold_lines','eb_old_gold_payouts','eb_schemes','eb_scheme_payments','eb_bill_payments','eb_bill_lines'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_no_delete', t);
    execute format('create trigger %I before delete on public.%I for each row execute function public.eb_no_delete()', t || '_no_delete', t);
  end loop;
end $$;

revoke all on function public.eb_points_balance(uuid), public.eb_dues_balance(uuid), public.eb_scheme_paid(uuid), public.eb_save_customer(jsonb),
  public.eb_adjust_points(uuid,int,text), public.eb_collect_dues(uuid,numeric,text,text), public.eb_value_old_gold(jsonb), public.eb_take_old_gold(jsonb),
  public.eb_old_gold_payout(uuid,numeric,text,text), public.eb_cancel_old_gold(uuid,text), public.eb_save_plan(jsonb), public.eb_pay_scheme(uuid,int,text,text),
  public.eb_join_scheme(jsonb), public.eb_close_scheme_early(uuid,text) from public, anon;
grant execute on function public.eb_points_balance(uuid), public.eb_dues_balance(uuid), public.eb_scheme_paid(uuid), public.eb_save_customer(jsonb),
  public.eb_adjust_points(uuid,int,text), public.eb_collect_dues(uuid,numeric,text,text), public.eb_value_old_gold(jsonb), public.eb_take_old_gold(jsonb),
  public.eb_old_gold_payout(uuid,numeric,text,text), public.eb_cancel_old_gold(uuid,text), public.eb_save_plan(jsonb), public.eb_pay_scheme(uuid,int,text,text),
  public.eb_join_scheme(jsonb), public.eb_close_scheme_early(uuid,text) to authenticated;
