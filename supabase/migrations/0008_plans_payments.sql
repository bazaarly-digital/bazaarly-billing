-- Ease Bill · S3: plans, prices, payments by Razorpay, reminders (decision 115). Safe to run more than once.
--  • Every plan has every feature. Plans differ by logins and branches:
--      Starter: owner + 2 staff, 1 branch · Standard: owner + 5 staff, 1 branch · Pro: unlimited staff, 2 branches,
--      more branches at ₹499 a month each. The trial is Pro.
--  • Monthly, or yearly at 10 months' price. Amounts are in paise.
--  • Bazaarly is not GST registered yet: no GST is added; each payment gets a plain receipt.
--  • Only the server (service key) records payments, after checking Razorpay's signature.

alter table public.eb_shop add column if not exists billing_period text check (billing_period in ('month','year'));
alter table public.eb_shop add column if not exists extra_branches int not null default 0 check (extra_branches >= 0);
alter table public.eb_shop add column if not exists autopay_subscription text;   -- Razorpay subscription id while auto-pay is on
alter table public.eb_shop add column if not exists autopay_status text;         -- created / authenticated / active / halted / cancelled
-- a lower plan chosen for the next period starts here (set when it is paid for)
alter table public.eb_shop add column if not exists next_plan text check (next_plan in ('starter','standard','pro'));
alter table public.eb_shop add column if not exists next_extra int;
alter table public.eb_shop add column if not exists next_period text check (next_period in ('month','year'));
alter table public.eb_shop add column if not exists next_starts_at timestamptz;

-- Payments: one row per Razorpay order or auto-pay charge. Owner reads; only the server writes.
create table if not exists public.eb_payments (
  shop_id        uuid not null references public.eb_shop(id) on delete restrict,
  id             uuid primary key default gen_random_uuid(),
  kind           text not null check (kind in ('once','autopay')),
  plan           text not null check (plan in ('starter','standard','pro')),
  period         text not null check (period in ('month','year')),
  extra_branches int not null default 0,
  amount_paise   int not null check (amount_paise >= 0),
  credit_paise   int not null default 0,     -- unused days of the old plan taken off an upgrade
  status         text not null default 'created' check (status in ('created','paid','failed')),
  rzp_order_id   text unique,
  rzp_payment_id text unique,
  rzp_subscription_id text,
  method         text,
  receipt_no     text unique,
  period_start   timestamptz,
  period_end     timestamptz,
  created_by_name text,
  created_at     timestamptz not null default now(),
  paid_at        timestamptz
);
create index if not exists eb_payments_shop on public.eb_payments(shop_id, created_at desc);

-- Server only: Razorpay plan ids made for each price (so auto-pay can charge the right amount)
create table if not exists public.eb_rzp_plans (key text primary key, rzp_plan_id text not null, created_at timestamptz not null default now());
-- Server only: Bazaarly receipt numbers, BZR/2627/00001, a new series each April
create table if not exists public.eb_receipt_series (fy text primary key, next_no int not null default 1);
-- Server only: reminder SMS already sent, so each goes once
create table if not exists public.eb_reminders_sent (shop_id uuid not null references public.eb_shop(id), kind text not null, ends_at timestamptz not null,
  sent_at timestamptz not null default now(), primary key (shop_id, kind, ends_at));

-- ── Prices and limits ───────────────────────────────────────────────
create or replace function public.eb_plan_price(p_plan text, p_period text, p_extra int default 0) returns int
language sql immutable as $$
  select (case p_plan when 'starter' then 49900 when 'standard' then 69900 when 'pro' then 149900 end
          + case when p_plan = 'pro' then greatest(coalesce(p_extra, 0), 0) * 49900 else 0 end)
         * case p_period when 'year' then 10 else 1 end
$$;
-- staff besides the owner; null = no limit
create or replace function public.eb_staff_limit(p_plan text) returns int
language sql immutable as $$ select case p_plan when 'starter' then 2 when 'standard' then 5 else null end $$;
create or replace function public.eb_branch_allowance(p_plan text, p_extra int) returns int
language sql immutable as $$ select case when p_plan in ('pro','trial') then 2 + greatest(coalesce(p_extra, 0), 0) else 1 end $$;
create or replace function public.eb_plan_name(p_plan text) returns text
language sql immutable as $$ select case p_plan when 'starter' then 'Starter' when 'standard' then 'Standard' when 'pro' then 'Pro' else 'Free trial' end $$;

-- Raises if the shop's plan has no room for one more active staff member (p_user: the person
-- being added or switched on, not counted twice). Runs as the database owner; names the shop.
create or replace function public.eb_check_staff_room(p_user uuid) returns void
language plpgsql stable security definer set search_path = public as $$
declare s public.eb_shop; v_lim int; v_n int;
begin
  select * into s from public.eb_shop where id = public.eb_shop_id();
  v_lim := public.eb_staff_limit(s.plan);
  if v_lim is null then return; end if;
  select count(*) into v_n from public.eb_staff where shop_id = s.id and active and role <> 'owner' and user_id <> p_user;
  if v_n >= v_lim then
    raise exception 'Your % plan allows the owner and % staff. Switch someone off, or upgrade to add more.', public.eb_plan_name(s.plan), v_lim;
  end if;
end $$;

-- ── What a payment would cost and cover (owner, for the Plans page and the server) ──
-- Same plan: a renewal, from the end of the paid time. Higher plan: starts now, and the unused
-- days of the current plan are taken off. Lower plan: starts when the current period ends, and
-- only if the shop's staff and branches fit in it.
create or replace function public.eb_quote_plan(p_plan text, p_period text, p_extra int default 0) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare s public.eb_shop; v_price int; v_cur int; v_paid boolean; v_start timestamptz; v_credit int := 0; v_kind text;
  v_staff int; v_branches int; v_len interval; v_cur_len interval;
begin
  if public.eb_role() is distinct from 'owner' then raise exception 'Only the owner can choose the plan'; end if;
  if p_plan not in ('starter','standard','pro') or p_period not in ('month','year') then raise exception 'Pick a plan'; end if;
  if p_plan <> 'pro' and coalesce(p_extra, 0) > 0 then raise exception 'Extra branches are for the Pro plan'; end if;
  if coalesce(p_extra, 0) not between 0 and 20 then raise exception 'Up to 20 extra branches'; end if;
  select * into s from public.eb_shop where id = public.eb_shop_id();
  v_price := public.eb_plan_price(p_plan, p_period, p_extra);
  v_len := case p_period when 'year' then interval '1 year' else interval '1 month' end;
  v_paid := s.plan <> 'trial' and s.paid_until > now();
  select count(*) into v_staff from public.eb_staff where shop_id = s.id and active and role <> 'owner';
  select count(*) into v_branches from public.eb_branches where shop_id = s.id and active;
  if not v_paid then
    v_kind := 'new'; v_start := now();
  else
    v_cur := public.eb_plan_price(s.plan, coalesce(s.billing_period, 'month'), s.extra_branches);
    v_cur_len := case s.billing_period when 'year' then interval '1 year' else interval '1 month' end;
    if p_plan = s.plan and p_period = coalesce(s.billing_period, 'month') and coalesce(p_extra, 0) = s.extra_branches then
      v_kind := 'renew'; v_start := s.paid_until;
    elsif v_price::numeric / extract(epoch from v_len) > v_cur::numeric / extract(epoch from v_cur_len) then
      v_kind := 'upgrade'; v_start := now();
      -- unused share of what the current period cost, using its real calendar length (a month can be 28–31 days)
      v_credit := least(v_price, v_cur, floor(v_cur * extract(epoch from (s.paid_until - now())) / extract(epoch from (s.paid_until - (s.paid_until - v_cur_len))) / 100) * 100);
    else
      v_kind := 'downgrade'; v_start := s.paid_until;
    end if;
  end if;
  if v_kind in ('new','downgrade','renew') then
    if public.eb_staff_limit(p_plan) is not null and v_staff > public.eb_staff_limit(p_plan) then
      raise exception '% allows % staff, and % are switched on. Switch some off in Staff first.', public.eb_plan_name(p_plan), public.eb_staff_limit(p_plan), v_staff;
    end if;
    if v_branches > public.eb_branch_allowance(p_plan, p_extra) then
      raise exception '% allows % branch%, and the shop has %. Close a branch or add extra branches first.', public.eb_plan_name(p_plan),
        public.eb_branch_allowance(p_plan, p_extra), case when public.eb_branch_allowance(p_plan, p_extra) = 1 then '' else 'es' end, v_branches;
    end if;
  end if;
  return jsonb_build_object('kind', v_kind, 'plan', p_plan, 'period', p_period, 'extra_branches', coalesce(p_extra, 0),
    'price_paise', v_price, 'credit_paise', v_credit, 'amount_paise', v_price - v_credit,
    'starts_at', v_start, 'ends_at', v_start + v_len);
end $$;

-- ── Server only: record a payment Razorpay has confirmed (signature already checked) ──
-- Idempotent: the same Razorpay payment id is only counted once. p = { shop_id, kind, plan, period,
-- extra_branches, amount_paise, credit_paise, rzp_order_id, rzp_payment_id, rzp_subscription_id, method, starts_at, by }
create or replace function public.eb_record_payment(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s public.eb_shop; v_id uuid; v_start timestamptz; v_end timestamptz; v_len interval; v_fy text; v_no int; v_receipt text;
  v_plan text := p->>'plan'; v_period text := p->>'period'; v_extra int := coalesce((p->>'extra_branches')::int, 0); v_row public.eb_payments;
begin
  select * into v_row from public.eb_payments where rzp_payment_id = p->>'rzp_payment_id';
  if v_row.id is not null then return jsonb_build_object('id', v_row.id, 'receipt_no', v_row.receipt_no, 'already', true); end if;
  select * into s from public.eb_shop where id = (p->>'shop_id')::uuid for update;
  if s.id is null then raise exception 'Shop not found'; end if;
  v_len := case v_period when 'year' then interval '1 year' else interval '1 month' end;
  -- a renewal or lower plan follows on from the paid time; anything else starts now
  v_start := greatest(now(), coalesce(nullif(p->>'starts_at', '')::timestamptz, now()));
  if p->>'kind' = 'autopay' and s.plan <> 'trial' and s.paid_until > now() then v_start := s.paid_until; end if;
  v_end := v_start + v_len;
  v_fy := public.eb_fy(public.eb_today());
  insert into public.eb_receipt_series(fy) values (v_fy) on conflict do nothing;
  update public.eb_receipt_series set next_no = next_no + 1 where fy = v_fy returning next_no - 1 into v_no;
  v_receipt := 'BZR/' || v_fy || '/' || lpad(v_no::text, 5, '0');
  update public.eb_payments set status = 'paid', rzp_payment_id = p->>'rzp_payment_id', method = p->>'method', receipt_no = v_receipt,
         period_start = v_start, period_end = v_end, paid_at = now()
   where rzp_order_id = p->>'rzp_order_id' and p->>'rzp_order_id' is not null and status <> 'paid' and shop_id = s.id returning id into v_id;
  if v_id is null then
    insert into public.eb_payments(shop_id, kind, plan, period, extra_branches, amount_paise, credit_paise, status, rzp_order_id, rzp_payment_id,
           rzp_subscription_id, method, receipt_no, period_start, period_end, created_by_name, paid_at)
    values (s.id, p->>'kind', v_plan, v_period, v_extra, (p->>'amount_paise')::int, coalesce((p->>'credit_paise')::int, 0), 'paid',
           nullif(p->>'rzp_order_id', ''), p->>'rzp_payment_id', nullif(p->>'rzp_subscription_id', ''), p->>'method', v_receipt,
           v_start, v_end, p->>'by', now())
    returning id into v_id;
  end if;
  if v_start > now() + interval '1 minute' and s.plan <> 'trial' and s.paid_until > now() and (v_plan <> s.plan or v_extra <> s.extra_branches) then
    -- a lower plan for the next period: switches when the current one ends
    update public.eb_shop set paid_until = v_end, next_plan = v_plan, next_extra = v_extra, next_period = v_period, next_starts_at = v_start, updated_at = now() where id = s.id;
  else
    update public.eb_shop set plan = v_plan, billing_period = v_period, extra_branches = v_extra, paid_until = v_end,
           branch_limit = public.eb_branch_allowance(v_plan, v_extra), next_plan = null, next_extra = null, next_period = null, next_starts_at = null,
           updated_at = now() where id = s.id;
  end if;
  insert into public.eb_activity_log(shop_id, user_name, action, details)
  values (s.id, coalesce(p->>'by', 'Auto-pay'), 'plan.paid', jsonb_build_object('plan', v_plan, 'period', v_period, 'extra_branches', v_extra,
          'amount', (p->>'amount_paise')::int / 100.0, 'receipt_no', v_receipt, 'until', v_end, 'kind', p->>'kind'));
  return jsonb_build_object('id', v_id, 'receipt_no', v_receipt, 'period_end', v_end);
end $$;

-- Server only (daily): a lower plan paid for in advance switches on when the old period ends
create or replace function public.eb_apply_next_plans() returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update public.eb_shop set plan = next_plan, extra_branches = coalesce(next_extra, 0), billing_period = next_period,
         branch_limit = public.eb_branch_allowance(next_plan, next_extra), next_plan = null, next_extra = null, next_period = null, next_starts_at = null
   where next_plan is not null and next_starts_at <= now();
  get diagnostics n = row_count;
  return n;
end $$;

-- Server only (daily): reminder SMS due today, 3 days before the end and on the last day, for
-- shops without auto-pay. Each is handed out once (kept in eb_reminders_sent).
create or replace function public.eb_take_reminders() returns table(shop_id uuid, phone text, shop_name text, ends_at timestamptz, kind text)
language plpgsql security definer set search_path = public as $$
begin
  return query
  with due as (
    select s.id, s.owner_phone, s.shop_name, case when s.plan = 'trial' then s.trial_ends_at else s.paid_until end as e
      from public.eb_shop s
     where s.owner_phone is not null and coalesce(s.autopay_status, '') not in ('active','authenticated')),
  k as (
    select d.*, case ((d.e at time zone 'Asia/Kolkata')::date - public.eb_today()) when 3 then 'd3' when 0 then 'd0' end as kind from due d),
  ins as (
    insert into public.eb_reminders_sent(shop_id, kind, ends_at)
    select k.id, k.kind, k.e from k where k.kind is not null
    on conflict do nothing returning eb_reminders_sent.shop_id, eb_reminders_sent.kind)
  select k.id, k.owner_phone, k.shop_name, k.e, k.kind from k join ins on ins.shop_id = k.id and ins.kind = k.kind;
end $$;

-- What the Plans page and the top bar need (extends eb_access from 0007)
create or replace function public.eb_access() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'plan', s.plan, 'period', s.billing_period, 'extra_branches', s.extra_branches,
    'ends_at', case when s.plan = 'trial' then s.trial_ends_at else s.paid_until end,
    'days_left', greatest(0, ceil(extract(epoch from (case when s.plan = 'trial' then s.trial_ends_at else s.paid_until end) - now()) / 86400))::int,
    'read_only', not coalesce(case when s.plan = 'trial' then s.trial_ends_at > now() else s.paid_until > now() end, false),
    'branch_limit', s.branch_limit, 'staff_limit', public.eb_staff_limit(s.plan),
    'staff_count', (select count(*) from public.eb_staff t where t.shop_id = s.id and t.active and t.role <> 'owner'),
    'autopay', s.autopay_status in ('active','authenticated'), 'autopay_status', s.autopay_status,
    'next_plan', s.next_plan, 'next_starts_at', s.next_starts_at)
  from public.eb_shop s where s.id = public.eb_shop_id()
$$;

revoke all on function public.eb_record_payment(jsonb), public.eb_apply_next_plans(), public.eb_take_reminders() from public, anon, authenticated;
grant execute on function public.eb_record_payment(jsonb), public.eb_apply_next_plans(), public.eb_take_reminders() to service_role;
revoke all on function public.eb_quote_plan(text,text,int), public.eb_check_staff_room(uuid) from public, anon;
grant execute on function public.eb_quote_plan(text,text,int), public.eb_plan_price(text,text,int), public.eb_staff_limit(text) to authenticated;
