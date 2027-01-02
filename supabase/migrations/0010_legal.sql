-- Ease Bill · S6: Terms, Privacy Policy, refunds, and what happens to data after a shop stops (decision 122).
-- Safe to run more than once.
--
--  • The owner agrees to the current version at sign-up (tick box) or, for an existing shop, on a one-time
--    screen. Each agreement is kept: who, which version, when.
--  • A shop whose trial or plan ended and was not renewed stays read-only for 6 months. 30 days before
--    that, the owner gets an SMS (a shop counts as warned only once the SMS was sent). After 6 months it is listed in the control centre as "Due for deletion".
--    Nothing is deleted until Bazaarly presses Delete and types the shop's name. Payment receipts stay
--    (8 years, accounts law); the shop's name stays on them.

-- The version of the Terms and Privacy Policy in force. Change it (and TERMS_VERSION in lib/legal.ts)
-- when the text changes in a way owners must agree to again.
create or replace function public.eb_terms_version() returns text language sql immutable as $$ select '2027-01-02' $$;

alter table public.eb_shop add column if not exists terms_version     text;
alter table public.eb_shop add column if not exists terms_accepted_at timestamptz;
alter table public.eb_shop add column if not exists deletion_warned_at timestamptz;
alter table public.eb_shop add column if not exists deleted_at        timestamptz;

create table if not exists public.eb_terms_agreed (
  id         bigserial primary key,
  shop_id    uuid not null references public.eb_shop(id) on delete cascade,
  user_id    uuid,
  user_name  text,
  version    text not null,
  agreed_at  timestamptz not null default now()
);
create index if not exists eb_terms_agreed_shop on public.eb_terms_agreed(shop_id, agreed_at desc);

-- A short record that a shop's data was deleted (kept by Bazaarly; no customer data in it)
create table if not exists public.eb_cc_deletions (
  shop_id     uuid primary key,
  shop_name   text not null,
  ended_at    timestamptz,
  warned_at   timestamptz,
  deleted_at  timestamptz not null default now(),
  rows_deleted int not null default 0
);

-- Record an agreement (used by eb_create_shop and eb_accept_terms)
create or replace function public.eb_record_terms(p_shop uuid, p_user uuid, p_name text) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into public.eb_terms_agreed(shop_id, user_id, user_name, version) values (p_shop, p_user, p_name, public.eb_terms_version());
  update public.eb_shop set terms_version = public.eb_terms_version(), terms_accepted_at = now() where id = p_shop;
end $$;

-- The owner agrees on the one-time screen (works even when the shop is read-only)
create or replace function public.eb_accept_terms(p_version text) returns void
language plpgsql security definer set search_path = public as $$
declare v_shop uuid := public.eb_shop_id();
begin
  if public.eb_role() is distinct from 'owner' then raise exception 'Only the owner can agree to the terms'; end if;
  if p_version is distinct from public.eb_terms_version() then raise exception 'The terms have changed. Please reload the page.'; end if;
  perform public.eb_record_terms(v_shop, auth.uid(), public.eb_staff_name());
  insert into public.eb_activity_log(shop_id, user_id, user_name, action, details)
  values (v_shop, auth.uid(), public.eb_staff_name(), 'terms.agreed', jsonb_build_object('version', p_version));
end $$;

-- When a shop's paid time or trial ended (null while it is still running)
create or replace function public.eb_ended_at(s public.eb_shop) returns timestamptz
language sql stable as $$
  select case when s.plan = 'trial' then (case when s.trial_ends_at <= now() then s.trial_ends_at end)
              else (case when s.paid_until <= now() then s.paid_until end) end
$$;

-- Server only (daily): shops that ended 5 months ago and still need the 30-day warning SMS.
-- A shop that renewed since is cleared, so it would be warned again only after a new ending.
-- The server marks a shop warned (eb_mark_deletion_warned) only once the SMS has really been sent.
create or replace function public.eb_deletion_warnings_due() returns table(shop_id uuid, phone text, shop_name text, delete_on timestamptz)
language plpgsql security definer set search_path = public as $$
begin
  update public.eb_shop s set deletion_warned_at = null
   where s.deletion_warned_at is not null and (public.eb_ended_at(s) is null or public.eb_ended_at(s) > now() - interval '5 months');
  return query
  select s.id, s.owner_phone, s.shop_name, greatest(public.eb_ended_at(s) + interval '6 months', now() + interval '30 days')
    from public.eb_shop s
   where s.deleted_at is null and s.deletion_warned_at is null and s.owner_phone is not null and public.eb_ended_at(s) <= now() - interval '5 months';
end $$;

create or replace function public.eb_mark_deletion_warned(p_shop uuid) returns void
language sql security definer set search_path = public as $$
  update public.eb_shop set deletion_warned_at = now() where id = p_shop and deletion_warned_at is null
$$;

-- Due for deletion: ended over 6 months ago and warned at least 30 days ago
create or replace function public.eb_due_for_deletion(s public.eb_shop) returns boolean
language sql stable as $$
  select s.deleted_at is null and public.eb_ended_at(s) <= now() - interval '6 months'
     and s.deletion_warned_at is not null and s.deletion_warned_at <= now() - interval '30 days'
$$;

-- Records that can never be deleted (bills, payments, activity log…) still cannot be, with one exception:
-- eb_cc_delete_shop, removing a whole shop after the 6 months (decision 122). It marks, for its own
-- database step only, which shop is being deleted; rows of any other shop stay protected.
create or replace function public.eb_deleting_shop(p_shop uuid) returns boolean language sql stable as $$
  select coalesce(current_setting('eb.delete_shop', true), '') = p_shop::text
$$;
create or replace function public.eb_no_delete() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' and public.eb_deleting_shop(old.shop_id) then return old; end if;
  raise exception '% records cannot be deleted', tg_table_name;
end $$;
create or replace function public.eb_no_bill_delete() returns trigger language plpgsql as $$
begin
  if public.eb_deleting_shop(old.shop_id) then return old; end if;
  raise exception 'Bills cannot be deleted; mark them Deleted instead';
end $$;
create or replace function public.eb_log_is_permanent() returns trigger language plpgsql as $$
begin
  if tg_level = 'ROW' and tg_op = 'DELETE' and public.eb_deleting_shop(old.shop_id) then return old; end if;
  raise exception 'The activity log cannot be changed or deleted';
end $$;

-- Server only (control centre): delete a shop's data once it is due, after Bazaarly types its name.
-- Keeps: the shop's name and its payment receipts (accounts), the used-trial mobile number (so the
-- free trial is not taken again), and a one-line record in eb_cc_deletions. Returns the login ids
-- to remove, which the server then deletes.
create or replace function public.eb_cc_delete_shop(p_shop uuid, p_confirm text) returns uuid[]
language plpgsql security definer set search_path = public as $$
declare s public.eb_shop; v_users uuid[]; t text; v_left int; v_pass int := 0; v_total int := 0; n int; v_keep text[] :=
  array['eb_shop','eb_payments','eb_trials','eb_receipt_series','eb_cc_requests','eb_cc_deletions','eb_rzp_plans','eb_reminders_sent'];
begin
  select * into s from public.eb_shop where id = p_shop for update;
  if s.id is null then raise exception 'Shop not found'; end if;
  if not public.eb_due_for_deletion(s) then raise exception 'This shop is not due for deletion'; end if;
  if p_confirm is distinct from s.shop_name then raise exception 'Type the shop name exactly as shown to confirm'; end if;
  select array_agg(user_id) into v_users from public.eb_staff where shop_id = p_shop;
  perform set_config('eb.delete_shop', p_shop::text, true);   -- this step only (see eb_deleting_shop)
  delete from public.eb_user_branch where branch_id in (select id from public.eb_branches where shop_id = p_shop);
  -- delete every other table's rows for this shop; tables that point at each other are retried until all are gone
  loop
    v_pass := v_pass + 1; v_left := 0;
    for t in select c.table_name from information_schema.columns c join pg_tables pt on pt.tablename = c.table_name and pt.schemaname = 'public'
              where c.table_schema = 'public' and c.column_name = 'shop_id' and c.table_name like 'eb\_%' and c.table_name <> all (v_keep) loop
      begin
        execute format('delete from public.%I where shop_id = $1', t) using p_shop;
        get diagnostics n = row_count; v_total := v_total + n;
      exception when foreign_key_violation then v_left := v_left + 1;
      end;
    end loop;
    exit when v_left = 0;
    if v_pass > 20 then raise exception 'Could not delete everything (linked records remain); nothing was deleted'; end if;
  end loop;
  insert into public.eb_cc_deletions(shop_id, shop_name, ended_at, warned_at, rows_deleted) values (s.id, s.shop_name, public.eb_ended_at(s), s.deletion_warned_at, v_total)
  on conflict (shop_id) do nothing;
  perform set_config('eb.delete_shop', '', true);
  update public.eb_shop set deleted_at = now(), address = null, phone = null, gstin = null, pan = null, upi_id = null, terms = null, owner_phone = null,
         paused_message = null, help_until = null, autopay_subscription = null where id = p_shop;
  return coalesce(v_users, '{}');
end $$;

-- The control centre list and the daily email learn about deletions (extends 0009)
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
        then public.eb_plan_price(s.plan, coalesce(s.billing_period, 'month'), s.extra_branches) / case when s.billing_period = 'year' then 12 else 1 end else 0 end,
      'terms_version', s.terms_version, 'deletion_warned_at', s.deletion_warned_at, 'due_deletion', public.eb_due_for_deletion(s)
    ) as x from public.eb_shop s where s.deleted_at is null) q
$$;

create or replace function public.eb_cc_deletion_state(p_shop uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('ended_at', public.eb_ended_at(s), 'warned_at', s.deletion_warned_at, 'due', public.eb_due_for_deletion(s),
         'terms_version', s.terms_version, 'terms_accepted_at', s.terms_accepted_at)
  from public.eb_shop s where s.id = p_shop
$$;

create or replace function public.eb_cc_daily() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'signups', (select coalesce(jsonb_agg(jsonb_build_object('shop', s.shop_name, 'phone', s.owner_phone)), '[]') from public.eb_shop s where s.created_at > now() - interval '1 day'),
    'payments', (select coalesce(jsonb_agg(jsonb_build_object('shop', s.shop_name, 'amount_paise', p.amount_paise, 'plan', p.plan, 'kind', p.kind, 'receipt_no', p.receipt_no)), '[]')
                   from public.eb_payments p join public.eb_shop s on s.id = p.shop_id where p.status = 'paid' and p.paid_at > now() - interval '1 day'),
    'autopay_failed', (select coalesce(jsonb_agg(jsonb_build_object('shop', s.shop_name, 'phone', s.owner_phone)), '[]') from public.eb_shop s where s.autopay_status = 'halted' and s.deleted_at is null),
    'trials_ending', (select coalesce(jsonb_agg(jsonb_build_object('shop', s.shop_name, 'phone', s.owner_phone, 'ends_at', s.trial_ends_at) order by s.trial_ends_at), '[]')
                        from public.eb_shop s where s.plan = 'trial' and s.trial_ends_at between now() and now() + interval '3 days'),
    'plans_ending', (select coalesce(jsonb_agg(jsonb_build_object('shop', s.shop_name, 'phone', s.owner_phone, 'ends_at', s.paid_until) order by s.paid_until), '[]')
                       from public.eb_shop s where s.plan <> 'trial' and s.paid_until between now() and now() + interval '3 days'
                        and coalesce(s.autopay_status, '') not in ('active','authenticated')),
    'due_deletion', (select coalesce(jsonb_agg(jsonb_build_object('shop', s.shop_name, 'phone', s.owner_phone)), '[]') from public.eb_shop s where public.eb_due_for_deletion(s)),
    'totals', (select jsonb_build_object('shops', count(*), 'trial', count(*) filter (where plan = 'trial' and trial_ends_at > now()),
                 'paying', count(*) filter (where plan <> 'trial' and paid_until > now())) from public.eb_shop where deleted_at is null))
$$;

-- eb_access learns whether the owner still has to agree to the current terms (extends 0009)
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
    'is_support', coalesce((select t.is_support from public.eb_staff t where t.user_id = public.eb_uid()), false),
    'terms_ok', s.terms_version is not distinct from public.eb_terms_version(),
    'delete_after', case when s.deletion_warned_at is not null then greatest(public.eb_ended_at(s) + interval '6 months', s.deletion_warned_at + interval '30 days') end)
  from public.eb_shop s where s.id = public.eb_shop_id()
$$;

revoke all on public.eb_cc_deletions from public, anon, authenticated;
grant all on public.eb_cc_deletions to service_role;
revoke all on function public.eb_record_terms(uuid, uuid, text), public.eb_deletion_warnings_due(), public.eb_mark_deletion_warned(uuid) from public, anon, authenticated;
grant execute on function public.eb_deletion_warnings_due(), public.eb_mark_deletion_warned(uuid) to service_role;
revoke all on function public.eb_accept_terms(text) from public, anon;
grant execute on function public.eb_accept_terms(text), public.eb_terms_version() to authenticated;
do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'eb\_cc\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
  end loop;
end $$;
