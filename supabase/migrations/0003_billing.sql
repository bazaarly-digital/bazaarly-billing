-- Ease Bill · step 3: shop details, bill numbers, the price calculation, bills, payments.
-- The server does every calculation; the screen only shows what the server works out.
-- Safe to run more than once.

-- ── Shop details printed on bills (one row per shop, table made in step 1)
alter table public.eb_shop add column if not exists address text;
alter table public.eb_shop add column if not exists phone text;
alter table public.eb_shop add column if not exists gstin text check (gstin is null or gstin ~ '^[0-9]{2}[A-Z0-9]{13}$');
alter table public.eb_shop add column if not exists pan text check (pan is null or pan ~ '^[A-Z]{5}[0-9]{4}[A-Z]$');
alter table public.eb_shop add column if not exists state_name text;
alter table public.eb_shop add column if not exists state_code text check (state_code is null or state_code ~ '^[0-9]{2}$');
alter table public.eb_shop add column if not exists upi_id text check (upi_id is null or upi_id ~ '^[A-Za-z0-9._-]{2,64}@[A-Za-z0-9.-]{2,64}$');
alter table public.eb_shop add column if not exists terms text;
alter table public.eb_shop add column if not exists bill_prefix text not null default 'GST' check (bill_prefix ~ '^[A-Z]{1,6}$');
alter table public.eb_shop add column if not exists cashier_discount_limit numeric(12,2) not null default 0 check (cashier_discount_limit >= 0);

-- The shop's details as printed by the current branch: the branch's address, phone, GSTIN,
-- state and bill prefix where it has its own, otherwise the shop's.
create or replace function public.eb_apply_branch(s public.eb_shop) returns public.eb_shop
language plpgsql stable security definer set search_path = public as $$
declare b public.eb_branches;
begin
  select * into b from public.eb_branches where id = public.eb_branch_id() and shop_id = s.id;
  if b.id is not null then
    s.address := coalesce(b.address, s.address); s.phone := coalesce(b.phone, s.phone);
    s.gstin := coalesce(b.gstin, s.gstin); s.state_name := coalesce(b.state_name, s.state_name);
    s.state_code := coalesce(b.state_code, s.state_code); s.bill_prefix := coalesce(b.bill_prefix, s.bill_prefix);
  end if;
  return s;
end $$;

-- ── Bill number series, one per branch per financial year (April–March)
create table if not exists public.eb_bill_series (
  shop_id     uuid not null default public.eb_shop_id() references public.eb_shop(id) on delete restrict,
  branch_id   uuid not null default public.eb_branch_id() references public.eb_branches(id),  -- each branch has its own series
  fy      text not null check (fy ~ '^[0-9]{4}$'),   -- '2627' = Apr 2026 – Mar 2027
  next_no int not null default 1 check (next_no > 0),
  primary key (shop_id, branch_id, fy)
);

create or replace function public.eb_fy(d date) returns text
language sql immutable as $$
  select case when extract(month from d) >= 4
    then to_char(d, 'YY') || to_char(d + interval '1 year', 'YY')
    else to_char(d - interval '1 year', 'YY') || to_char(d, 'YY') end
$$;

-- ── Bills ───────────────────────────────────────────────────────────
create table if not exists public.eb_bills (
  shop_id     uuid not null default public.eb_shop_id() references public.eb_shop(id) on delete restrict,
  branch_id   uuid not null default public.eb_branch_id() references public.eb_branches(id),
  id            uuid primary key default gen_random_uuid(),
  bill_no       text not null,
  fy            text not null,
  seq           int  not null,
  bill_date     date not null,
  created_at    timestamptz not null default now(),
  created_by    uuid references auth.users(id) on delete set null,
  created_by_name text,
  customer_name text, customer_phone text, customer_address text,
  customer_gstin text, customer_pan text, customer_state_code text,
  inter_state   boolean not null default false,
  metal_value numeric(14,2) not null, va_value numeric(14,2) not null, making_value numeric(14,2) not null,
  stone_value numeric(14,2) not null, mrp_taxable numeric(14,2) not null,
  discount    numeric(14,2) not null default 0,
  taxable     numeric(14,2) not null,
  cgst numeric(14,2) not null, sgst numeric(14,2) not null, igst numeric(14,2) not null,
  round_off   numeric(6,2) not null,
  total       numeric(14,2) not null,
  rates       jsonb not null default '{}'::jsonb,      -- the day's rates used, for reprints
  status      text not null default 'completed' check (status in ('completed','deleted')),
  delete_reason text, deleted_by_name text, deleted_at timestamptz,
  unique (shop_id, branch_id, fy, seq),
  unique (shop_id, bill_no)
);
create index if not exists eb_bills_date on public.eb_bills(shop_id, branch_id, bill_date);

create table if not exists public.eb_bill_lines (
  shop_id     uuid not null default public.eb_shop_id() references public.eb_shop(id) on delete restrict,
  branch_id   uuid not null default public.eb_branch_id() references public.eb_branches(id),
  id          bigserial primary key,
  bill_id     uuid not null references public.eb_bills(id) on delete restrict,
  line_no     int not null,
  piece_id    uuid not null references public.eb_pieces(id) on delete restrict,
  tag text not null, item_name text not null, hsn text, purity_code text, pricing text not null,
  gross_g numeric(10,3), stone_g numeric(10,3), net_g numeric(10,3),
  rate_per_g numeric(12,2), va_pct numeric(6,2), va_g numeric(10,3), va_value numeric(14,2),
  making_type text, making_input numeric(12,2), making_value numeric(14,2),
  stone_value numeric(14,2), metal_value numeric(14,2), mrp numeric(14,2),
  huid text, gst_pct numeric(5,2) not null,
  line_value numeric(14,2) not null,   -- before discount and GST
  discount numeric(14,2) not null default 0,
  taxable numeric(14,2) not null,
  unique (bill_id, line_no)
);

create table if not exists public.eb_bill_payments (
  shop_id     uuid not null default public.eb_shop_id() references public.eb_shop(id) on delete restrict,
  branch_id   uuid not null default public.eb_branch_id() references public.eb_branches(id),
  id       bigserial primary key,
  bill_id  uuid not null references public.eb_bills(id) on delete restrict,
  method   text not null check (method in ('cash','upi','card')),
  amount   numeric(14,2) not null check (amount > 0),
  received numeric(14,2),          -- cash handed over (change = received − amount)
  ref      text
);

-- ── The calculation ─────────────────────────────────────────────────
-- p = { lines: [{piece_id, va_pct?, making_type?, making_value?}], discount, customer_state_code }
-- Returns { lines: [...], totals: {...}, rates: {...} }. p_lock = true locks the pieces (when billing).
create or replace function public.eb_compute(p jsonb, p_lock boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_role text := public.eb_role();
  v_shop public.eb_shop;
  l jsonb; v_piece record; v_rate numeric; v_n int := 0;
  v_lines jsonb := '[]'::jsonb; v_rates jsonb := '{}'::jsonb; v_missing text[] := '{}';
  v_va_pct numeric; v_mt text; v_mv numeric; v_metal numeric; v_va_g numeric; v_va numeric; v_mk numeric; v_value numeric; v_mrp_tax numeric;
  v_sum numeric := 0; v_disc numeric := round(coalesce(nullif(p->>'discount','')::numeric, 0), 2);
  v_ids uuid[] := '{}'; v_cust_state text := nullif(trim(p->>'customer_state_code'), ''); v_inter boolean;
  t_metal numeric := 0; t_va numeric := 0; t_mk numeric := 0; t_stone numeric := 0; t_mrp numeric := 0;
  v_out jsonb := '[]'::jsonb; v_left numeric; i int; v_line jsonb; v_ld numeric; v_tax numeric; v_cnt int;
  v_groups jsonb := '{}'::jsonb; g text; v_cgst numeric := 0; v_sgst numeric := 0; v_igst numeric := 0; v_taxable numeric := 0;
  v_gross numeric; v_total numeric;
begin
  if v_role is null then raise exception 'Please sign in as Ease Bill staff'; end if;
  select * into v_shop from public.eb_shop where id = public.eb_shop_id();
  v_shop := public.eb_apply_branch(v_shop);
  if jsonb_typeof(p->'lines') <> 'array' or jsonb_array_length(p->'lines') = 0 then raise exception 'Add at least one piece'; end if;
  if v_disc < 0 then raise exception 'Discount cannot be negative'; end if;
  v_inter := v_cust_state is not null and v_shop.state_code is not null and v_cust_state <> v_shop.state_code;

  for l in select * from jsonb_array_elements(p->'lines') loop
    v_n := v_n + 1;
    if (l->>'piece_id')::uuid = any(v_ids) then raise exception 'The same piece is on the bill twice'; end if;
    v_ids := v_ids || (l->>'piece_id')::uuid;
    if p_lock then perform 1 from public.eb_pieces where id = (l->>'piece_id')::uuid for update; end if;
    select pc.*, it.name item_name, it.hsn, it.gst_pct, it.pricing, pu.code purity_code, pu.id pur_id
      into v_piece
      from public.eb_pieces pc join public.eb_items it on it.id = pc.item_id
      left join public.eb_purities pu on pu.id = it.purity_id
     where pc.id = (l->>'piece_id')::uuid;
    if v_piece.id is null then raise exception 'Piece not found'; end if;
    if v_piece.status <> 'in_stock' then raise exception 'Tag % is not in stock (%)', v_piece.tag, replace(v_piece.status, '_', ' '); end if;

    if v_piece.pricing = 'weight' then
      v_rate := public.eb_rate(v_piece.pur_id);   -- the branch's own rate today, else the shop's
      if v_rate is null then v_missing := v_missing || v_piece.purity_code; continue; end if;
      v_rates := v_rates || jsonb_build_object(v_piece.purity_code, v_rate);
      -- VA / making may be changed on the bill by the owner or a manager only
      if (l ? 'va_pct' or l ? 'making_value' or l ? 'making_type') and v_role = 'cashier'
         and (coalesce((l->>'va_pct')::numeric, v_piece.va_pct) <> v_piece.va_pct
           or coalesce((l->>'making_value')::numeric, v_piece.making_value) <> v_piece.making_value
           or coalesce(l->>'making_type', v_piece.making_type) <> v_piece.making_type) then
        raise exception 'Only the owner or a manager can change VA or making on a bill';
      end if;
      v_va_pct := coalesce(nullif(l->>'va_pct','')::numeric, v_piece.va_pct);
      v_mt := coalesce(nullif(l->>'making_type',''), v_piece.making_type);
      v_mv := coalesce(nullif(l->>'making_value','')::numeric, v_piece.making_value);
      if v_va_pct < 0 or v_va_pct > 100 or v_mv < 0 then raise exception 'VA or making for % is not valid', v_piece.tag; end if;
      v_metal := round(v_piece.net_g * v_rate, 2);
      v_va_g  := round(v_piece.net_g * v_va_pct / 100, 3);
      v_va    := round(v_va_g * v_rate, 2);
      v_mk    := case v_mt when 'per_g' then round(v_piece.net_g * v_mv, 2) when 'fixed' then round(v_mv, 2) else round(v_metal * v_mv / 100, 2) end;
      v_value := v_metal + v_va + v_mk + v_piece.stone_value;
      t_metal := t_metal + v_metal; t_va := t_va + v_va; t_mk := t_mk + v_mk; t_stone := t_stone + v_piece.stone_value;
      v_lines := v_lines || jsonb_build_object('line_no', v_n, 'piece_id', v_piece.id, 'tag', v_piece.tag, 'item_name', v_piece.item_name,
        'hsn', v_piece.hsn, 'purity_code', v_piece.purity_code, 'pricing', 'weight', 'gross_g', v_piece.gross_g, 'stone_g', v_piece.stone_g,
        'net_g', v_piece.net_g, 'rate_per_g', v_rate, 'va_pct', v_va_pct, 'va_g', v_va_g, 'va_value', v_va, 'making_type', v_mt,
        'making_input', v_mv, 'making_value', v_mk, 'stone_value', v_piece.stone_value, 'metal_value', v_metal, 'mrp', null,
        'huid', v_piece.huid, 'gst_pct', v_piece.gst_pct, 'line_value', v_value,
        'item_va_pct', v_piece.va_pct, 'item_making_type', v_piece.making_type, 'item_making_value', v_piece.making_value);
    else
      -- MRP includes GST: value before GST = MRP ÷ (1 + GST%)
      v_mrp_tax := round(v_piece.mrp * 100 / (100 + v_piece.gst_pct), 2);
      t_mrp := t_mrp + v_mrp_tax; v_value := v_mrp_tax;
      v_lines := v_lines || jsonb_build_object('line_no', v_n, 'piece_id', v_piece.id, 'tag', v_piece.tag, 'item_name', v_piece.item_name,
        'hsn', v_piece.hsn, 'purity_code', null, 'pricing', 'mrp', 'gross_g', v_piece.gross_g, 'mrp', v_piece.mrp,
        'huid', v_piece.huid, 'gst_pct', v_piece.gst_pct, 'line_value', v_value);
    end if;
    v_sum := v_sum + v_value;
  end loop;

  if array_length(v_missing, 1) > 0 then
    raise exception 'Today''s rate is not set for %. Set it on the Today''s rates page first.', array_to_string(array(select distinct unnest(v_missing)), ', ');
  end if;
  if v_disc > v_sum then raise exception 'Discount cannot be more than the bill value'; end if;
  if v_disc > 0 and v_role = 'cashier' and v_disc > v_shop.cashier_discount_limit then
    raise exception 'Cashiers can give a discount of up to ₹%. Ask the owner or a manager.', v_shop.cashier_discount_limit;
  end if;

  -- Share the discount across lines by value; the last line takes the paise left over.
  v_left := v_disc; v_cnt := jsonb_array_length(v_lines); i := 0;
  for v_line in select * from jsonb_array_elements(v_lines) loop
    i := i + 1;
    v_ld := case when i = v_cnt then v_left when v_sum = 0 then 0 else round(v_disc * (v_line->>'line_value')::numeric / v_sum, 2) end;
    v_left := v_left - v_ld;
    v_tax := (v_line->>'line_value')::numeric - v_ld;
    v_out := v_out || (v_line || jsonb_build_object('discount', v_ld, 'taxable', v_tax));
    g := (v_line->>'gst_pct');
    v_groups := v_groups || jsonb_build_object(g, coalesce((v_groups->>g)::numeric, 0) + v_tax);
    v_taxable := v_taxable + v_tax;
  end loop;

  -- GST is worked out on the total of each GST rate
  for g in select * from jsonb_object_keys(v_groups) loop
    if v_inter then v_igst := v_igst + round((v_groups->>g)::numeric * g::numeric / 100, 2);
    else
      v_cgst := v_cgst + round((v_groups->>g)::numeric * g::numeric / 200, 2);
      v_sgst := v_sgst + round((v_groups->>g)::numeric * g::numeric / 200, 2);
    end if;
  end loop;
  v_gross := v_taxable + v_cgst + v_sgst + v_igst;
  v_total := round(v_gross, 0);

  return jsonb_build_object('lines', v_out, 'rates', v_rates, 'totals', jsonb_build_object(
    'metal_value', t_metal, 'va_value', t_va, 'making_value', t_mk, 'stone_value', t_stone, 'mrp_taxable', t_mrp,
    'value', v_sum, 'discount', v_disc, 'taxable', v_taxable, 'cgst', v_cgst, 'sgst', v_sgst, 'igst', v_igst,
    'inter_state', v_inter, 'gross', v_gross, 'round_off', v_total - v_gross, 'total', v_total,
    'net_g', (select coalesce(sum((x->>'net_g')::numeric), 0) from jsonb_array_elements(v_out) x)));
end $$;

-- Preview for the billing screen (no locks, nothing saved)
create or replace function public.eb_quote(p jsonb) returns jsonb
language sql security definer set search_path = public as $$ select public.eb_compute(p, false) $$;

-- ── Make the bill ───────────────────────────────────────────────────
-- p = quote input + { expected_total, customer:{name,phone,address,gstin,pan,state_code}, payments:[{method,amount,received,ref}] }
create or replace function public.eb_create_bill(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_q jsonb; v_t jsonb; v_total numeric; v_paid numeric := 0; v_cash numeric := 0; pay jsonb; l jsonb;
  v_fy text := public.eb_fy(public.eb_today()); v_seq int; v_no text; v_id uuid; v_shop public.eb_shop;
  c jsonb := coalesce(p->'customer', '{}'::jsonb);
  v_name text := nullif(trim(c->>'name'), ''); v_phone text := nullif(regexp_replace(coalesce(c->>'phone',''), '\D', '', 'g'), '');
  v_pan text := upper(nullif(trim(c->>'pan'), '')); v_gstin text := upper(nullif(trim(c->>'gstin'), ''));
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

  -- Payments must add up to the total
  for pay in select * from jsonb_array_elements(coalesce(p->'payments', '[]'::jsonb)) loop
    if (pay->>'amount')::numeric <= 0 then continue; end if;
    v_paid := v_paid + (pay->>'amount')::numeric;
    if pay->>'method' = 'cash' then v_cash := v_cash + (pay->>'amount')::numeric; end if;
  end loop;
  if v_paid <> v_total then raise exception 'Payments add up to ₹% but the bill is ₹%', v_paid, v_total; end if;
  -- Income Tax Act s.269ST: no cash of ₹2,00,000 or more for one bill
  if v_cash >= 200000 then raise exception 'Cash of ₹2,00,000 or more on one bill is not allowed by law. Take the rest by UPI or card.'; end if;
  -- Rule 114B: PAN needed for jewellery bills above ₹2,00,000
  if v_total > 200000 and (v_name is null or v_pan is null) then
    raise exception 'For bills above ₹2,00,000 the customer''s name and PAN are needed';
  end if;

  insert into public.eb_bill_series(fy) values (v_fy) on conflict do nothing;
  update public.eb_bill_series set next_no = next_no + 1 where fy = v_fy returning next_no - 1 into v_seq;
  v_no := v_shop.bill_prefix || '/' || v_fy || '/' || lpad(v_seq::text, 5, '0');

  insert into public.eb_bills(bill_no, fy, seq, bill_date, created_by, created_by_name, customer_name, customer_phone, customer_address,
    customer_gstin, customer_pan, customer_state_code, inter_state, metal_value, va_value, making_value, stone_value, mrp_taxable,
    discount, taxable, cgst, sgst, igst, round_off, total, rates)
  values (v_no, v_fy, v_seq, public.eb_today(), public.eb_uid(), public.eb_staff_name(), v_name, v_phone, nullif(trim(c->>'address'), ''),
    v_gstin, v_pan, coalesce(nullif(c->>'state_code',''), left(v_gstin, 2), v_shop.state_code), (v_t->>'inter_state')::boolean,
    (v_t->>'metal_value')::numeric, (v_t->>'va_value')::numeric, (v_t->>'making_value')::numeric, (v_t->>'stone_value')::numeric,
    (v_t->>'mrp_taxable')::numeric, (v_t->>'discount')::numeric, (v_t->>'taxable')::numeric, (v_t->>'cgst')::numeric,
    (v_t->>'sgst')::numeric, (v_t->>'igst')::numeric, (v_t->>'round_off')::numeric, v_total, v_q->'rates')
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

  for pay in select * from jsonb_array_elements(coalesce(p->'payments', '[]'::jsonb)) loop
    if (pay->>'amount')::numeric > 0 then
      insert into public.eb_bill_payments(bill_id, method, amount, received, ref)
      values (v_id, pay->>'method', (pay->>'amount')::numeric, nullif(pay->>'received','')::numeric, nullif(trim(pay->>'ref'), ''));
    end if;
  end loop;

  perform public.eb_log('bill.created', jsonb_build_object('bill_id', v_id, 'bill_no', v_no, 'total', v_total, 'discount', v_t->'discount'));
  return jsonb_build_object('id', v_id, 'bill_no', v_no, 'total', v_total);
end $$;

-- ── Delete a bill: number stays (GST), pieces go back to stock ──────
create or replace function public.eb_delete_bill(p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare v_no text;
begin
  if coalesce(public.eb_role(), '') not in ('owner','manager') then raise exception 'Only the owner or a manager can delete a bill'; end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'Give a reason'; end if;
  update public.eb_bills set status = 'deleted', delete_reason = trim(p_reason), deleted_by_name = public.eb_staff_name(), deleted_at = now()
   where id = p_id and status = 'completed' returning bill_no into v_no;
  if v_no is null then raise exception 'Bill not found or already deleted'; end if;
  update public.eb_pieces set status = 'in_stock' where id in (select piece_id from public.eb_bill_lines where bill_id = p_id);
  perform public.eb_log('bill.deleted', jsonb_build_object('bill_id', p_id, 'bill_no', v_no, 'reason', trim(p_reason)));
end $$;

-- ── Settings (owner) ────────────────────────────────────────────────
create or replace function public.eb_save_shop(p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare v_old jsonb; v_new jsonb;
begin
  if public.eb_role() is distinct from 'owner' then raise exception 'Only the owner can change settings'; end if;
  select to_jsonb(s) into v_old from public.eb_shop s where id = public.eb_shop_id();
  update public.eb_shop set shop_name = public.eb_j_text(p,'shop_name'), address = public.eb_j_text(p,'address'), phone = public.eb_j_text(p,'phone'),
    gstin = upper(public.eb_j_text(p,'gstin')), pan = upper(public.eb_j_text(p,'pan')), state_name = public.eb_j_text(p,'state_name'),
    state_code = public.eb_j_text(p,'state_code'), upi_id = public.eb_j_text(p,'upi_id'), terms = public.eb_j_text(p,'terms'),
    bill_prefix = coalesce(upper(public.eb_j_text(p,'bill_prefix')), 'GST'),
    cashier_discount_limit = coalesce(public.eb_j_num(p,'cashier_discount_limit'), 0), updated_at = now()
  where id = public.eb_shop_id();
  select to_jsonb(s) into v_new from public.eb_shop s where id = public.eb_shop_id();
  perform public.eb_log('settings.changed', jsonb_build_object('changes',
    (select coalesce(jsonb_object_agg(k, jsonb_build_object('old', v_old->k, 'new', v_new->k)), '{}')
       from jsonb_object_keys(v_new) k where k <> 'updated_at' and v_old->k is distinct from v_new->k)));
end $$;

-- Next bill number for this year. Can only move forward (e.g. to carry on from old software).
create or replace function public.eb_set_next_bill_no(p_next int) returns void
language plpgsql security definer set search_path = public as $$
declare v_fy text := public.eb_fy(public.eb_today()); v_cur int;
begin
  if public.eb_role() is distinct from 'owner' then raise exception 'Only the owner can change bill numbers'; end if;
  perform public.eb_need_branch();   -- the series of the branch chosen in the top bar
  insert into public.eb_bill_series(fy) values (v_fy) on conflict do nothing;
  select next_no into v_cur from public.eb_bill_series where fy = v_fy for update;
  if p_next < v_cur then raise exception 'The next bill number can only move forward (it is % now)', v_cur; end if;
  update public.eb_bill_series set next_no = p_next where fy = v_fy;
  perform public.eb_log('bill_no.set', jsonb_build_object('fy', v_fy, 'old', v_cur, 'new', p_next, 'branch', (select name from public.eb_branches where id = public.eb_branch_id())));
end $$;

-- ── Row level security ──────────────────────────────────────────────
alter table public.eb_shop          enable row level security;
alter table public.eb_bill_series   enable row level security;
alter table public.eb_bills         enable row level security;
alter table public.eb_bill_lines    enable row level security;
alter table public.eb_bill_payments enable row level security;
do $$ declare t text; begin
  foreach t in array array['eb_shop','eb_bill_series','eb_bills','eb_bill_lines','eb_bill_payments'] loop
    execute format('drop policy if exists %I on public.%I', t || '_read', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.eb_role() is not null)', t || '_read', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('revoke insert, update, delete on public.%I from authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;
-- Bills can never be removed from the database (GST needs every number)
create or replace function public.eb_no_bill_delete() returns trigger language plpgsql as $$
begin raise exception 'Bills cannot be deleted; mark them Deleted instead'; end $$;
drop trigger if exists eb_bills_no_delete on public.eb_bills;
create trigger eb_bills_no_delete before delete on public.eb_bills for each row execute function public.eb_no_bill_delete();

revoke all on function public.eb_compute(jsonb, boolean) from public, anon, authenticated;
revoke all on function public.eb_quote(jsonb), public.eb_create_bill(jsonb), public.eb_delete_bill(uuid,text),
  public.eb_save_shop(jsonb), public.eb_set_next_bill_no(int) from public, anon;
grant execute on function public.eb_quote(jsonb), public.eb_create_bill(jsonb), public.eb_delete_bill(uuid,text),
  public.eb_save_shop(jsonb), public.eb_set_next_bill_no(int), public.eb_fy(date) to authenticated;
