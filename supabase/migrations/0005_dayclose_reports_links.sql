-- Ease Bill · step 5: cash out, day close, customer bill links. Reports read existing tables.
-- Safe to run more than once.

-- ── Customer bill link ──────────────────────────────────────────────
alter table public.eb_shop add column if not exists bill_link_on boolean not null default true;
-- 64 hex characters from two random UUIDs (244 random bits): cannot be guessed
alter table public.eb_bills add column if not exists share_token text unique
  default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
alter table public.eb_bills add column if not exists share_off boolean not null default false;
update public.eb_bills set share_token = replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '') where share_token is null;

create or replace function public.eb_set_bill_link(p_bill uuid, p_off boolean) returns void
language plpgsql security definer set search_path = public as $$
declare v_no text;
begin
  if coalesce(public.eb_role(), '') not in ('owner','manager') then raise exception 'Only the owner or a manager can change a bill link'; end if;
  update public.eb_bills set share_off = p_off where id = p_bill returning bill_no into v_no;
  if v_no is null then raise exception 'Bill not found'; end if;
  perform public.eb_log(case when p_off then 'bill.link_off' else 'bill.link_on' end, jsonb_build_object('bill_id', p_bill, 'bill_no', v_no));
end $$;

-- The only thing a signed-out visitor can read: one bill, by its secret link.
-- No PAN, no address, mobile partly hidden, nothing about other bills or the customer's history.
create or replace function public.eb_public_bill(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare b public.eb_bills; s public.eb_shop;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then return null; end if;
  -- Runs as the database owner (not eb_api): the visitor is signed out, so the bill's own shop is used
  select * into b from public.eb_bills where share_token = p_token and not share_off;
  if b.id is null then return null; end if;
  select * into s from public.eb_shop where id = b.shop_id;
  if not s.bill_link_on then return null; end if;
  select coalesce(br.address, s.address), coalesce(br.phone, s.phone), coalesce(br.gstin, s.gstin), coalesce(br.state_code, s.state_code)
    into s.address, s.phone, s.gstin, s.state_code from public.eb_branches br where br.id = b.branch_id;
  return jsonb_build_object(
    'shop', jsonb_build_object('shop_name', s.shop_name, 'address', s.address, 'phone', s.phone, 'gstin', s.gstin, 'state_code', s.state_code, 'terms', s.terms),
    'bill', jsonb_build_object('bill_no', b.bill_no, 'created_at', b.created_at, 'status', b.status, 'customer_name', b.customer_name,
      'customer_phone', case when b.customer_phone is null then null else left(b.customer_phone, 2) || '•••••' || right(b.customer_phone, 3) end,
      'customer_gstin', b.customer_gstin, 'customer_state_code', b.customer_state_code, 'inter_state', b.inter_state,
      'discount', b.discount, 'taxable', b.taxable, 'cgst', b.cgst, 'sgst', b.sgst, 'igst', b.igst, 'round_off', b.round_off, 'total', b.total,
      'metal_value', b.metal_value, 'making_value', b.making_value, 'stone_value', b.stone_value, 'rates', b.rates),
    'lines', (select coalesce(jsonb_agg(jsonb_build_object('tag', tag, 'item_name', item_name, 'hsn', hsn, 'purity_code', purity_code, 'pricing', pricing,
        'gross_g', gross_g, 'stone_g', stone_g, 'net_g', net_g, 'rate_per_g', rate_per_g, 'va_pct', va_pct, 'va_g', va_g, 'making_type', making_type,
        'making_input', making_input, 'making_value', making_value, 'stone_value', stone_value, 'mrp', mrp, 'huid', huid, 'line_value', line_value) order by line_no), '[]')
      from public.eb_bill_lines where bill_id = b.id and shop_id = b.shop_id),
    'payments', (select coalesce(jsonb_agg(jsonb_build_object('method', p.method, 'amount', p.amount, 'points', p.points,
        'voucher_no', o.voucher_no, 'scheme_no', sc.scheme_no) order by p.id), '[]')
      from public.eb_bill_payments p left join public.eb_old_gold o on o.id = p.voucher_id left join public.eb_schemes sc on sc.id = p.scheme_id
      where p.bill_id = b.id and p.shop_id = b.shop_id));
end $$;
revoke all on function public.eb_public_bill(text) from public;
grant execute on function public.eb_public_bill(text) to anon, authenticated;
revoke all on function public.eb_set_bill_link(uuid, boolean) from public, anon;
grant execute on function public.eb_set_bill_link(uuid, boolean) to authenticated;

-- ── Cash taken out of the drawer ────────────────────────────────────
create table if not exists public.eb_cash_out (
  shop_id     uuid not null default public.eb_shop_id() references public.eb_shop(id) on delete restrict,
  branch_id   uuid not null default public.eb_branch_id() references public.eb_branches(id),
  id          bigserial primary key,
  cash_date   date not null default public.eb_today(),
  amount      numeric(12,2) not null check (amount > 0),
  reason      text not null check (length(trim(reason)) >= 3),
  at          timestamptz not null default now(),
  by_name     text,
  cancelled_reason text,
  cancelled_by_name text
);
create index if not exists eb_cash_out_date on public.eb_cash_out(shop_id, branch_id, cash_date);

-- ── Day close ───────────────────────────────────────────────────────
create table if not exists public.eb_day_closes (
  shop_id     uuid not null default public.eb_shop_id() references public.eb_shop(id) on delete restrict,
  branch_id   uuid not null default public.eb_branch_id() references public.eb_branches(id),
  id            bigserial primary key,
  close_date    date not null,
  summary       jsonb not null,          -- the day's figures at the moment of closing
  expected_cash numeric(14,2) not null,
  counted_cash  numeric(14,2) not null check (counted_cash >= 0),
  difference    numeric(14,2) not null,  -- counted − expected (minus = short)
  notes_count   jsonb not null default '{}'::jsonb,   -- { "500": 12, "200": 4, ..., "coins": 37 }
  left_in_drawer numeric(14,2) not null check (left_in_drawer >= 0),
  note          text,
  closed_at     timestamptz not null default now(),
  closed_by_name text,
  reopened      boolean not null default false,
  reopen_reason text,
  reopened_by_name text,
  reopened_at   timestamptz
);
create unique index if not exists eb_day_closes_one_live on public.eb_day_closes(shop_id, branch_id, close_date) where not reopened;

create or replace function public.eb_add_cash_out(p_amount numeric, p_reason text) returns bigint
language plpgsql security definer set search_path = public as $$
declare v bigint;
begin
  if public.eb_role() is null then raise exception 'Please sign in as Ease Bill staff'; end if;
  perform public.eb_need_branch();
  if coalesce(p_amount, 0) <= 0 then raise exception 'Enter the amount'; end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'Say what the cash was for'; end if;
  if exists (select 1 from public.eb_day_closes where close_date = public.eb_today() and not reopened) then
    raise exception 'Today is already closed. Ask the owner or a manager to reopen it first.';
  end if;
  insert into public.eb_cash_out(amount, reason, by_name) values (round(p_amount, 2), trim(p_reason), public.eb_staff_name()) returning id into v;
  perform public.eb_log('cash.out', jsonb_build_object('id', v, 'amount', round(p_amount, 2), 'reason', trim(p_reason)));
  return v;
end $$;

create or replace function public.eb_cancel_cash_out(p_id bigint, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare c public.eb_cash_out;
begin
  if coalesce(public.eb_role(), '') not in ('owner','manager') then raise exception 'Only the owner or a manager can cancel a cash-out entry'; end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'Give a reason'; end if;
  select * into c from public.eb_cash_out where id = p_id for update;
  if c.id is null or c.cancelled_reason is not null then raise exception 'Entry not found or already cancelled'; end if;
  if exists (select 1 from public.eb_day_closes where close_date = c.cash_date and not reopened) then raise exception 'That day is closed. Reopen it first.'; end if;
  update public.eb_cash_out set cancelled_reason = trim(p_reason), cancelled_by_name = public.eb_staff_name() where id = p_id;
  perform public.eb_log('cash.out_cancelled', jsonb_build_object('id', p_id, 'amount', c.amount, 'reason', trim(p_reason)));
end $$;

-- All the figures for one day, worked out from the records
create or replace function public.eb_day_summary(p_date date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_open numeric; v_open_from date;
  v_bills int; v_deleted int; v_sales numeric; v_taxable numeric; v_gst numeric; v_disc numeric;
  v_pay jsonb; v_cash_bills numeric; v_dues_cash numeric; v_scheme_cash numeric; v_og_cash numeric; v_out numeric; v_expected numeric;
  v_dues_coll jsonb; v_scheme_coll jsonb; v_og_bought jsonb; v_first text; v_last text;
begin
  if public.eb_role() is null then raise exception 'Please sign in as Ease Bill staff'; end if;
  perform public.eb_need_branch();
  -- Opening cash = what was left in the drawer at the last close before this day
  select left_in_drawer, close_date into v_open, v_open_from from public.eb_day_closes where close_date < p_date and not reopened order by close_date desc limit 1;
  v_open := coalesce(v_open, 0);
  select count(*) filter (where status = 'completed'), count(*) filter (where status = 'deleted'),
         coalesce(sum(total) filter (where status = 'completed'), 0), coalesce(sum(taxable) filter (where status = 'completed'), 0),
         coalesce(sum(cgst + sgst + igst) filter (where status = 'completed'), 0), coalesce(sum(discount) filter (where status = 'completed'), 0),
         min(bill_no), max(bill_no)
    into v_bills, v_deleted, v_sales, v_taxable, v_gst, v_disc, v_first, v_last
    from public.eb_bills where bill_date = p_date;
  select coalesce(jsonb_object_agg(method, amt), '{}') into v_pay from (
    select p.method, sum(p.amount) amt from public.eb_bill_payments p join public.eb_bills b on b.id = p.bill_id
     where b.bill_date = p_date and b.status = 'completed' group by p.method) x;
  v_cash_bills := coalesce((v_pay->>'cash')::numeric, 0);
  select coalesce(jsonb_object_agg(method, amt), '{}') into v_dues_coll from (
    select method, sum(amount) amt from public.eb_due_payments where branch_id = public.eb_branch_id() and (at at time zone 'Asia/Kolkata')::date = p_date group by method) x;
  select coalesce(jsonb_object_agg(method, amt), '{}') into v_scheme_coll from (
    select method, sum(amount) amt from public.eb_scheme_payments where branch_id = public.eb_branch_id() and (paid_at at time zone 'Asia/Kolkata')::date = p_date group by method) x;
  v_dues_cash := coalesce((v_dues_coll->>'cash')::numeric, 0);
  v_scheme_cash := coalesce((v_scheme_coll->>'cash')::numeric, 0);
  select coalesce(sum(amount), 0) into v_og_cash from public.eb_old_gold_payouts where branch_id = public.eb_branch_id() and method = 'cash' and (at at time zone 'Asia/Kolkata')::date = p_date;
  select coalesce(sum(amount), 0) into v_out from public.eb_cash_out where cash_date = p_date and cancelled_reason is null;
  select jsonb_build_object('vouchers', count(*), 'fine_g', coalesce(sum(l.fine), 0), 'value', coalesce(sum(o.value), 0)) into v_og_bought
    from public.eb_old_gold o left join lateral (select sum(fine_g) fine from public.eb_old_gold_lines where voucher_id = o.id) l on true
   where o.branch_id = public.eb_branch_id() and (o.created_at at time zone 'Asia/Kolkata')::date = p_date and o.status <> 'cancelled';
  v_expected := v_open + v_cash_bills + v_dues_cash + v_scheme_cash - v_og_cash - v_out;
  return jsonb_build_object('date', p_date, 'opening', v_open, 'opening_from', v_open_from,
    'bills', v_bills, 'deleted', v_deleted, 'sales', v_sales, 'taxable', v_taxable, 'gst', v_gst, 'discount', v_disc,
    'average', case when v_bills > 0 then round(v_sales / v_bills, 2) else 0 end, 'first_bill', v_first, 'last_bill', v_last,
    'payments', v_pay, 'dues_collected', v_dues_coll, 'scheme_collected', v_scheme_coll, 'old_gold', v_og_bought,
    'cash_bills', v_cash_bills, 'cash_dues', v_dues_cash, 'cash_scheme', v_scheme_cash, 'cash_old_gold_paid', v_og_cash, 'cash_out', v_out,
    'expected_cash', v_expected);
end $$;

-- p = { date, notes_count: {"500": n, ..., "coins": ₹}, counted_cash?, left_in_drawer, note }
create or replace function public.eb_close_day(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_date date := coalesce(nullif(p->>'date', '')::date, public.eb_today()); v_sum jsonb; v_counted numeric := 0; k text; v_n numeric;
  v_left numeric; v_diff numeric; v_id bigint;
begin
  if public.eb_role() is null then raise exception 'Please sign in as Ease Bill staff'; end if;
  perform public.eb_need_branch();
  if v_date > public.eb_today() then raise exception 'You cannot close a day that has not happened yet'; end if;
  if exists (select 1 from public.eb_day_closes where close_date = v_date and not reopened) then
    raise exception '% is already closed. Ask the owner or a manager to reopen it.', to_char(v_date, 'DD Mon YYYY');
  end if;
  -- Count from the notes, or a plain total
  if jsonb_typeof(p->'notes_count') = 'object' and (select count(*) from jsonb_object_keys(p->'notes_count')) > 0 then
    for k in select * from jsonb_object_keys(p->'notes_count') loop
      v_n := coalesce(nullif(p->'notes_count'->>k, '')::numeric, 0);
      if v_n < 0 then raise exception 'Counts cannot be negative'; end if;
      if k = 'coins' then v_counted := v_counted + v_n;
      elsif k in ('2000','500','200','100','50','20','10') then
        if v_n <> trunc(v_n) then raise exception 'Note counts must be whole numbers'; end if;
        v_counted := v_counted + k::numeric * v_n;
      else raise exception 'Unknown note %', k; end if;
    end loop;
  else v_counted := coalesce(nullif(p->>'counted_cash', '')::numeric, -1);
  end if;
  if v_counted < 0 then raise exception 'Count the cash in the drawer'; end if;
  v_sum := public.eb_day_summary(v_date);
  v_left := coalesce(nullif(p->>'left_in_drawer', '')::numeric, v_counted);
  if v_left < 0 or v_left > v_counted then raise exception 'Cash left in the drawer must be between ₹0 and the counted ₹%', v_counted; end if;
  v_diff := v_counted - (v_sum->>'expected_cash')::numeric;
  if v_diff <> 0 and length(trim(coalesce(p->>'note', ''))) < 3 then
    raise exception 'The drawer is % by ₹%. Write a note saying why.', case when v_diff < 0 then 'short' else 'over' end, abs(v_diff);
  end if;
  insert into public.eb_day_closes(close_date, summary, expected_cash, counted_cash, difference, notes_count, left_in_drawer, note, closed_by_name)
  values (v_date, v_sum, (v_sum->>'expected_cash')::numeric, v_counted, v_diff, coalesce(p->'notes_count', '{}'), v_left, nullif(trim(p->>'note'), ''), public.eb_staff_name())
  returning id into v_id;
  perform public.eb_log('day.closed', jsonb_build_object('date', v_date, 'expected', v_sum->'expected_cash', 'counted', v_counted, 'difference', v_diff, 'note', nullif(trim(p->>'note'), '')));
  return jsonb_build_object('id', v_id, 'difference', v_diff);
end $$;

create or replace function public.eb_reopen_day(p_date date, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare v bigint;
begin
  if coalesce(public.eb_role(), '') not in ('owner','manager') then raise exception 'Only the owner or a manager can reopen a day'; end if;
  perform public.eb_need_branch();
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'Give a reason'; end if;
  update public.eb_day_closes set reopened = true, reopen_reason = trim(p_reason), reopened_by_name = public.eb_staff_name(), reopened_at = now()
   where close_date = p_date and not reopened returning id into v;
  if v is null then raise exception 'That day is not closed'; end if;
  perform public.eb_log('day.reopened', jsonb_build_object('date', p_date, 'reason', trim(p_reason)));
end $$;

-- ── Settings (replaces step 4's: adds the bill link switch) ─────────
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
    bill_link_on = coalesce((p->>'bill_link_on')::boolean, bill_link_on),
    updated_at = now()
  where id = public.eb_shop_id();
  select to_jsonb(s) into v_new from public.eb_shop s where id = public.eb_shop_id();
  perform public.eb_log('settings.changed', jsonb_build_object('changes',
    (select coalesce(jsonb_object_agg(k, jsonb_build_object('old', v_old->k, 'new', v_new->k)), '{}')
       from jsonb_object_keys(v_new) k where k <> 'updated_at' and v_old->k is distinct from v_new->k)));
end $$;

-- ── Row level security ──────────────────────────────────────────────
do $$ declare t text; begin
  foreach t in array array['eb_cash_out','eb_day_closes'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_read', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.eb_role() is not null)', t || '_read', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('revoke insert, update, delete, truncate on public.%I from authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('drop trigger if exists %I on public.%I', t || '_no_delete', t);
    execute format('create trigger %I before delete on public.%I for each row execute function public.eb_no_delete()', t || '_no_delete', t);
  end loop;
end $$;
grant usage, select on all sequences in schema public to service_role;
revoke all on function public.eb_add_cash_out(numeric,text), public.eb_cancel_cash_out(bigint,text), public.eb_day_summary(date),
  public.eb_close_day(jsonb), public.eb_reopen_day(date,text) from public, anon;
grant execute on function public.eb_add_cash_out(numeric,text), public.eb_cancel_cash_out(bigint,text), public.eb_day_summary(date),
  public.eb_close_day(jsonb), public.eb_reopen_day(date,text) to authenticated;
