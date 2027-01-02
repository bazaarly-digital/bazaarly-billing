-- Ease Bill · S4: Bazaarly control centre (decisions 118, 119). Safe to run more than once.
--
--  • Bazaarly's admin panel never gets this database's master key. It calls the Ease Bill server
--    (/api/bazaarly) with a signed request, and the server runs only the eb_cc_ functions below.
--  • Everything Bazaarly does to a shop goes into that shop's activity log as "Bazaarly".
--  • "Let Bazaarly help": the owner allows it for 24 hours. Bazaarly then signs in as a separate
--    "Bazaarly support" login of that shop (manager level, all branches), view only unless the owner
--    also allowed changes. When the time is up, or the owner stops it, that login sees nothing.
--  • A paused shop is read-only and shows Bazaarly's message. Nothing is deleted.

alter table public.eb_shop add column if not exists paused_at      timestamptz;
alter table public.eb_shop add column if not exists paused_message text;
alter table public.eb_shop add column if not exists help_until     timestamptz;
alter table public.eb_shop add column if not exists help_can_edit  boolean not null default false;
alter table public.eb_staff add column if not exists is_support    boolean not null default false;

alter table public.eb_payments drop constraint if exists eb_payments_kind_check;
alter table public.eb_payments add constraint eb_payments_kind_check check (kind in ('once','autopay','manual'));
alter table public.eb_payments add column if not exists reference text;   -- cash / bank / UPI reference typed by Bazaarly

-- Bazaarly's private notes about a shop (never shown to the shop)
create table if not exists public.eb_cc_notes (
  id         uuid primary key default gen_random_uuid(),
  shop_id    uuid not null references public.eb_shop(id) on delete cascade,
  note       text not null check (length(trim(note)) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index if not exists eb_cc_notes_shop on public.eb_cc_notes(shop_id, created_at desc);
-- Each signed request from the admin panel is used once (stops a copied request being replayed)
create table if not exists public.eb_cc_requests (id text primary key, at timestamptz not null default now());
-- One-time tickets that turn into a "Bazaarly support" sign-in (kept as a hash, good for 2 minutes)
create table if not exists public.eb_help_tickets (
  hash       text primary key,
  shop_id    uuid not null references public.eb_shop(id) on delete cascade,
  expires_at timestamptz not null,
  used_at    timestamptz
);

-- ── Who is signed in: a support login only counts while the owner's permission lasts ──
create or replace function public.eb_staff_live(p_shop uuid, p_support boolean) returns boolean
language sql stable security definer set search_path = public as $$
  select not p_support or exists (select 1 from public.eb_shop h where h.id = p_shop and h.help_until > now())
$$;
create or replace function public.eb_shop_id() returns uuid
language sql stable security definer set search_path = public as $$
  select shop_id from public.eb_staff where user_id = auth.uid() and active and public.eb_staff_live(shop_id, is_support)
$$;
create or replace function public.eb_role() returns text
language sql stable security definer set search_path = public as $$
  select role from public.eb_staff where user_id = auth.uid() and active and public.eb_staff_live(shop_id, is_support)
$$;
create or replace function public.eb_all_branches() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role = 'owner' or all_branches from public.eb_staff where user_id = auth.uid() and active and public.eb_staff_live(shop_id, is_support)), false)
$$;
create or replace function public.eb_branch_id() returns uuid
language plpgsql stable security definer set search_path = public as $$
declare s public.eb_staff; u public.eb_user_branch; v uuid;
begin
  select * into s from public.eb_staff where user_id = auth.uid() and active and public.eb_staff_live(shop_id, is_support);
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

-- ── Can this shop change anything now? (replaces 0007's version) ──
create or replace function public.eb_shop_writable() returns boolean
language plpgsql stable security definer set search_path = public as $$
declare s public.eb_shop; v_support boolean;
begin
  select * into s from public.eb_shop where id = public.eb_shop_id();
  if s.id is null then return true; end if;
  select is_support into v_support from public.eb_staff where user_id = auth.uid();
  if coalesce(v_support, false) and not s.help_can_edit then
    raise exception 'Bazaarly support can only look at this shop. The owner has not allowed changes.';
  end if;
  if s.paused_at is not null then
    raise exception '%', coalesce(nullif(trim(s.paused_message), ''), 'This shop is paused by Bazaarly. Please call Bazaarly.');
  end if;
  if s.plan = 'trial' and s.trial_ends_at > now() then return true; end if;
  if s.plan <> 'trial' and s.paid_until > now() then return true; end if;
  if s.plan = 'trial' then
    raise exception 'Your free trial ended on %. You can still see and download everything. Choose a plan to keep billing.',
      to_char(s.trial_ends_at at time zone 'Asia/Kolkata', 'DD Mon YYYY');
  end if;
  raise exception 'Your Ease Bill plan ended on %. You can still see and download everything. Renew to keep billing.',
    to_char(coalesce(s.paid_until, now()) at time zone 'Asia/Kolkata', 'DD Mon YYYY');
end $$;

-- The support login is not staff: it never counts against the plan's staff limit
create or replace function public.eb_check_staff_room(p_user uuid) returns void
language plpgsql stable security definer set search_path = public as $$
declare s public.eb_shop; v_lim int; v_n int;
begin
  select * into s from public.eb_shop where id = public.eb_shop_id();
  v_lim := public.eb_staff_limit(s.plan);
  if v_lim is null then return; end if;
  select count(*) into v_n from public.eb_staff where shop_id = s.id and active and role <> 'owner' and not is_support and user_id <> p_user;
  if v_n >= v_lim then
    raise exception 'Your % plan allows the owner and % staff. Switch someone off, or upgrade to add more.', public.eb_plan_name(s.plan), v_lim;
  end if;
end $$;

-- What the top bar needs (extends 0008's eb_access)
create or replace function public.eb_access() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'plan', s.plan, 'period', s.billing_period, 'extra_branches', s.extra_branches,
    'ends_at', case when s.plan = 'trial' then s.trial_ends_at else s.paid_until end,
    'days_left', greatest(0, ceil(extract(epoch from (case when s.plan = 'trial' then s.trial_ends_at else s.paid_until end) - now()) / 86400))::int,
    'read_only', s.paused_at is not null or not coalesce(case when s.plan = 'trial' then s.trial_ends_at > now() else s.paid_until > now() end, false),
    'branch_limit', s.branch_limit, 'staff_limit', public.eb_staff_limit(s.plan),
    'staff_count', (select count(*) from public.eb_staff t where t.shop_id = s.id and t.active and t.role <> 'owner' and not t.is_support),
    'autopay', s.autopay_status in ('active','authenticated'), 'autopay_status', s.autopay_status,
    'next_plan', s.next_plan, 'next_starts_at', s.next_starts_at,
    'paused', s.paused_at is not null, 'paused_message', s.paused_message,
    'help_until', case when s.help_until > now() then s.help_until end, 'help_can_edit', s.help_can_edit,
    'is_support', coalesce((select t.is_support from public.eb_staff t where t.user_id = public.eb_uid()), false))
  from public.eb_shop s where s.id = public.eb_shop_id()
$$;

-- ── The owner: let Bazaarly help, or stop ──
create or replace function public.eb_allow_help(p_can_edit boolean) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare v timestamptz := now() + interval '24 hours'; v_shop uuid := public.eb_shop_id();
begin
  if public.eb_role() is distinct from 'owner' then raise exception 'Only the owner can let Bazaarly help'; end if;
  update public.eb_shop set help_until = v, help_can_edit = coalesce(p_can_edit, false) where id = v_shop;
  insert into public.eb_activity_log(shop_id, user_id, user_name, action, details)
  values (v_shop, auth.uid(), public.eb_staff_name(), 'help.allowed', jsonb_build_object('until', v, 'can_edit', coalesce(p_can_edit, false)));
  return v;
end $$;

create or replace function public.eb_stop_help() returns void
language plpgsql security definer set search_path = public as $$
declare v_shop uuid := public.eb_shop_id();
begin
  if public.eb_role() is distinct from 'owner' then raise exception 'Only the owner can do this'; end if;
  update public.eb_shop set help_until = null, help_can_edit = false where id = v_shop;
  update public.eb_help_tickets set used_at = now() where shop_id = v_shop and used_at is null;
  insert into public.eb_activity_log(shop_id, user_id, user_name, action, details)
  values (v_shop, auth.uid(), public.eb_staff_name(), 'help.stopped', '{}'::jsonb);
end $$;

-- ════════ Server only (service key, called by /api/bazaarly for the control centre) ════════

create or replace function public.eb_cc_log(p_shop uuid, p_action text, p_details jsonb) returns void
language sql security definer set search_path = public as $$
  insert into public.eb_activity_log(shop_id, user_name, action, details) values (p_shop, 'Bazaarly', p_action, coalesce(p_details, '{}'::jsonb))
$$;

-- A signed request id may be used only once; old ids are cleared after a day
create or replace function public.eb_cc_take_request(p_id text) returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from public.eb_cc_requests where at < now() - interval '1 day';
  insert into public.eb_cc_requests(id) values (p_id);
exception when unique_violation then
  raise exception 'This request was already used';
end $$;

-- Every shop, for the list and the totals
create or replace function public.eb_cc_shops() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by x->>'created_at' desc), '[]'::jsonb) from (
    select jsonb_build_object(
      'id', s.id, 'shop_name', s.shop_name, 'owner_phone', s.owner_phone, 'created_at', s.created_at,
      'owner_name', (select t.name from public.eb_staff t where t.shop_id = s.id and t.role = 'owner' limit 1),
      'plan', s.plan, 'period', s.billing_period, 'extra_branches', s.extra_branches,
      'ends_at', case when s.plan = 'trial' then s.trial_ends_at else s.paid_until end,
      'autopay_status', s.autopay_status, 'paused', s.paused_at is not null,
      'help_until', case when s.help_until > now() then s.help_until end,
      'staff', (select count(*) from public.eb_staff t where t.shop_id = s.id and t.active and t.role <> 'owner' and not t.is_support),
      'branches', (select count(*) from public.eb_branches b where b.shop_id = s.id and b.active),
      'last_bill_at', (select max(b.created_at) from public.eb_bills b where b.shop_id = s.id),
      'bills_30d', (select count(*) from public.eb_bills b where b.shop_id = s.id and b.created_at > now() - interval '30 days'),
      'monthly_paise', case when s.plan <> 'trial' and s.paid_until > now()
        then public.eb_plan_price(s.plan, coalesce(s.billing_period, 'month'), s.extra_branches) / case when s.billing_period = 'year' then 12 else 1 end else 0 end
    ) as x from public.eb_shop s) q
$$;

-- One shop: details, staff, branches, payments, Bazaarly notes and recent activity
create or replace function public.eb_cc_shop(p_shop uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'shop', (select to_jsonb(r) from (select s.id, s.shop_name, s.owner_phone, s.address, s.gstin, s.state_name, s.created_at, s.plan, s.billing_period as period,
               s.extra_branches, s.trial_ends_at, s.paid_until, s.autopay_status, s.next_plan, s.next_starts_at, s.paused_at, s.paused_message,
               case when s.help_until > now() then s.help_until end as help_until, s.help_can_edit, s.branch_limit from public.eb_shop s where s.id = p_shop) r),
    'staff', (select coalesce(jsonb_agg(jsonb_build_object('name', t.name, 'role', t.role, 'active', t.active, 'login', t.login) order by t.role <> 'owner', t.name), '[]')
                from public.eb_staff t where t.shop_id = p_shop and not t.is_support),
    'branches', (select coalesce(jsonb_agg(jsonb_build_object('name', b.name, 'active', b.active) order by b.created_at), '[]') from public.eb_branches b where b.shop_id = p_shop),
    'payments', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'receipt_no', p.receipt_no, 'paid_at', p.paid_at, 'plan', p.plan, 'period', p.period,
                   'extra_branches', p.extra_branches, 'amount_paise', p.amount_paise, 'kind', p.kind, 'method', p.method, 'reference', p.reference,
                   'period_start', p.period_start, 'period_end', p.period_end) order by p.paid_at desc), '[]')
                from public.eb_payments p where p.shop_id = p_shop and p.status = 'paid'),
    'notes', (select coalesce(jsonb_agg(jsonb_build_object('note', n.note, 'at', n.created_at) order by n.created_at desc), '[]') from public.eb_cc_notes n where n.shop_id = p_shop),
    'log', (select coalesce(jsonb_agg(jsonb_build_object('at', a.at, 'who', a.user_name, 'action', a.action, 'details', a.details) order by a.at desc), '[]')
              from (select * from public.eb_activity_log a where a.shop_id = p_shop and (a.action like 'cc.%' or a.action like 'help.%' or a.action like 'plan.%' or a.action like 'autopay.%')
                    order by a.at desc limit 40) a),
    'bills_30d', (select count(*) from public.eb_bills b where b.shop_id = p_shop and b.created_at > now() - interval '30 days'),
    'last_bill_at', (select max(b.created_at) from public.eb_bills b where b.shop_id = p_shop))
  where exists (select 1 from public.eb_shop where id = p_shop)
$$;

create or replace function public.eb_cc_extend_trial(p_shop uuid, p_days int) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare s public.eb_shop; v timestamptz;
begin
  select * into s from public.eb_shop where id = p_shop for update;
  if s.id is null then raise exception 'Shop not found'; end if;
  if s.plan <> 'trial' then raise exception 'This shop is on a paid plan, not a trial'; end if;
  if p_days is null or p_days < 1 or p_days > 365 then raise exception 'Days must be from 1 to 365'; end if;
  v := greatest(s.trial_ends_at, now()) + make_interval(days => p_days);
  update public.eb_shop set trial_ends_at = v, updated_at = now() where id = p_shop;
  perform public.eb_cc_log(p_shop, 'cc.trial_extended', jsonb_build_object('days', p_days, 'until', v));
  return v;
end $$;

-- A payment made outside Razorpay (cash, bank transfer, UPI to Bazaarly). Bazaarly chooses whether the
-- period starts now or when the current paid time ends. The shop's staff and branches must fit the plan.
create or replace function public.eb_cc_record_payment(p_shop uuid, p_plan text, p_period text, p_extra int, p_amount_paise int,
  p_method text, p_reference text, p_start text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s public.eb_shop; v_lim int; v_n int; v_b int; v_starts timestamptz; v_extra int := case when p_plan = 'pro' then greatest(coalesce(p_extra, 0), 0) else 0 end; r jsonb;
begin
  select * into s from public.eb_shop where id = p_shop;
  if s.id is null then raise exception 'Shop not found'; end if;
  if p_plan not in ('starter','standard','pro') then raise exception 'Choose Starter, Standard or Pro'; end if;
  if p_period not in ('month','year') then raise exception 'Choose monthly or yearly'; end if;
  if p_method not in ('cash','bank','upi') then raise exception 'Choose cash, bank transfer or UPI'; end if;
  if p_amount_paise is null or p_amount_paise < 100 then raise exception 'Enter the amount received'; end if;
  v_lim := public.eb_staff_limit(p_plan);
  select count(*) into v_n from public.eb_staff where shop_id = p_shop and active and role <> 'owner' and not is_support;
  if v_lim is not null and v_n > v_lim then
    raise exception '% allows % staff, and this shop has % switched on. The owner must switch some off first.', public.eb_plan_name(p_plan), v_lim, v_n;
  end if;
  select count(*) into v_b from public.eb_branches where shop_id = p_shop and active;
  if v_b > public.eb_branch_allowance(p_plan, v_extra) then
    raise exception '% with % extra branches allows % branches, and this shop has % open.', public.eb_plan_name(p_plan), v_extra, public.eb_branch_allowance(p_plan, v_extra), v_b;
  end if;
  v_starts := case when p_start = 'after' and s.plan <> 'trial' and s.paid_until > now() then s.paid_until else now() end;
  r := public.eb_record_payment(jsonb_build_object('shop_id', p_shop, 'kind', 'manual', 'plan', p_plan, 'period', p_period, 'extra_branches', v_extra,
         'amount_paise', p_amount_paise, 'method', p_method, 'starts_at', v_starts, 'by', 'Bazaarly'));
  update public.eb_payments set reference = nullif(trim(p_reference), '') where id = (r->>'id')::uuid;
  return r;
end $$;

create or replace function public.eb_cc_pause(p_shop uuid, p_message text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if length(trim(coalesce(p_message, ''))) < 5 then raise exception 'Write the message the shop will see'; end if;
  update public.eb_shop set paused_at = now(), paused_message = trim(p_message), updated_at = now() where id = p_shop;
  if not found then raise exception 'Shop not found'; end if;
  perform public.eb_cc_log(p_shop, 'cc.paused', jsonb_build_object('message', trim(p_message)));
end $$;

create or replace function public.eb_cc_resume(p_shop uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.eb_shop set paused_at = null, paused_message = null, updated_at = now() where id = p_shop and paused_at is not null;
  if not found then raise exception 'This shop is not paused'; end if;
  perform public.eb_cc_log(p_shop, 'cc.resumed', '{}'::jsonb);
end $$;

create or replace function public.eb_cc_add_note(p_shop uuid, p_note text) returns void
language sql security definer set search_path = public as $$
  insert into public.eb_cc_notes(shop_id, note) values (p_shop, trim(p_note))
$$;

-- Help: a one-time ticket, only while the owner's permission lasts
create or replace function public.eb_cc_help_ticket(p_shop uuid, p_hash text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.eb_shop where id = p_shop and help_until > now()) then
    raise exception 'The owner has not allowed Bazaarly to help, or the 24 hours are over';
  end if;
  insert into public.eb_help_tickets(hash, shop_id, expires_at) values (p_hash, p_shop, now() + interval '2 minutes');
end $$;

-- Use a ticket (once): links the shop's support login and returns the shop
create or replace function public.eb_cc_use_help_ticket(p_hash text, p_support_user uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare t public.eb_help_tickets; s public.eb_shop;
begin
  update public.eb_help_tickets set used_at = now() where hash = p_hash and used_at is null and expires_at > now() returning * into t;
  if t.hash is null then raise exception 'This help link has expired. Open it again from the control centre.'; end if;
  select * into s from public.eb_shop where id = t.shop_id and help_until > now();
  if s.id is null then raise exception 'The owner has not allowed Bazaarly to help, or the 24 hours are over'; end if;
  insert into public.eb_staff(shop_id, user_id, name, role, all_branches, active, login, is_support)
  values (s.id, p_support_user, 'Bazaarly support', 'manager', true, true, 'Bazaarly support', true)
  on conflict (shop_id, user_id) do update set active = true, role = 'manager', all_branches = true, is_support = true;
  perform public.eb_cc_log(s.id, 'help.entered', jsonb_build_object('can_edit', s.help_can_edit));
  return jsonb_build_object('shop_id', s.id, 'shop_name', s.shop_name, 'can_edit', s.help_can_edit, 'until', s.help_until);
end $$;

-- The morning email: what happened in the last day and what needs attention
create or replace function public.eb_cc_daily() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'signups', (select coalesce(jsonb_agg(jsonb_build_object('shop', s.shop_name, 'phone', s.owner_phone)), '[]') from public.eb_shop s where s.created_at > now() - interval '1 day'),
    'payments', (select coalesce(jsonb_agg(jsonb_build_object('shop', s.shop_name, 'amount_paise', p.amount_paise, 'plan', p.plan, 'kind', p.kind, 'receipt_no', p.receipt_no)), '[]')
                   from public.eb_payments p join public.eb_shop s on s.id = p.shop_id where p.status = 'paid' and p.paid_at > now() - interval '1 day'),
    'autopay_failed', (select coalesce(jsonb_agg(jsonb_build_object('shop', s.shop_name, 'phone', s.owner_phone)), '[]') from public.eb_shop s where s.autopay_status = 'halted'),
    'trials_ending', (select coalesce(jsonb_agg(jsonb_build_object('shop', s.shop_name, 'phone', s.owner_phone, 'ends_at', s.trial_ends_at) order by s.trial_ends_at), '[]')
                        from public.eb_shop s where s.plan = 'trial' and s.trial_ends_at between now() and now() + interval '3 days'),
    'plans_ending', (select coalesce(jsonb_agg(jsonb_build_object('shop', s.shop_name, 'phone', s.owner_phone, 'ends_at', s.paid_until) order by s.paid_until), '[]')
                       from public.eb_shop s where s.plan <> 'trial' and s.paid_until between now() and now() + interval '3 days'
                        and coalesce(s.autopay_status, '') not in ('active','authenticated')),
    'totals', (select jsonb_build_object('shops', count(*), 'trial', count(*) filter (where plan = 'trial' and trial_ends_at > now()),
                 'paying', count(*) filter (where plan <> 'trial' and paid_until > now())) from public.eb_shop))
$$;

revoke all on public.eb_cc_notes, public.eb_cc_requests, public.eb_help_tickets from public, anon, authenticated;
grant all on public.eb_cc_notes, public.eb_cc_requests, public.eb_help_tickets to service_role;
do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'eb\_cc\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
  end loop;
end $$;
revoke all on function public.eb_allow_help(boolean), public.eb_stop_help(), public.eb_staff_live(uuid, boolean) from public, anon;
grant execute on function public.eb_allow_help(boolean), public.eb_stop_help(), public.eb_staff_live(uuid, boolean) to authenticated;
