-- Ease Bill · S2: sign-up, 7-day trial, read-only after the trial (decision 112).
-- The plan columns and the one-trial-per-mobile table are in 0001. Safe to run more than once.

-- Can the signed-in shop make changes? True during the trial or a paid plan; otherwise it raises
-- a plain message. Used by the shop fence (0099): every insert or update a function makes passes
-- through it, so a read-only shop can still sign in, look and download, but not change anything.
-- Runs as the database owner and names the shop.
create or replace function public.eb_shop_writable() returns boolean
language plpgsql stable security definer set search_path = public as $$
declare s public.eb_shop;
begin
  select * into s from public.eb_shop where id = public.eb_shop_id();
  if s.id is null then return true; end if;
  if s.plan = 'trial' and s.trial_ends_at > now() then return true; end if;
  if s.plan <> 'trial' and s.paid_until > now() then return true; end if;
  if s.plan = 'trial' then
    raise exception 'Your free trial ended on %. You can still see and download everything. Choose a plan to keep billing.',
      to_char(s.trial_ends_at at time zone 'Asia/Kolkata', 'DD Mon YYYY');
  end if;
  raise exception 'Your Ease Bill plan ended on %. You can still see and download everything. Renew to keep billing.',
    to_char(coalesce(s.paid_until, now()) at time zone 'Asia/Kolkata', 'DD Mon YYYY');
end $$;

-- What the top bar needs: plan, trial or paid end date, days left, and whether the shop is read-only.
create or replace function public.eb_access() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'plan', s.plan,
    'ends_at', case when s.plan = 'trial' then s.trial_ends_at else s.paid_until end,
    'days_left', greatest(0, ceil(extract(epoch from (case when s.plan = 'trial' then s.trial_ends_at else s.paid_until end) - now()) / 86400))::int,
    'read_only', not coalesce(case when s.plan = 'trial' then s.trial_ends_at > now() else s.paid_until > now() end, false),
    'branch_limit', s.branch_limit)
  from public.eb_shop s where s.id = public.eb_shop_id()
$$;

-- For the server only (service key): the login id for a mobile number (stored as 91XXXXXXXXXX)
create or replace function public.eb_user_id_by_phone(p_phone text) returns uuid
language sql stable security definer set search_path = public as $$
  select id from auth.users where phone = regexp_replace(p_phone, '\D', '', 'g') limit 1
$$;

-- For Bazaarly only (service key; used by payments in S3 and the control centre in S4):
-- set a shop's plan and how long it is paid for. Pro includes 2 branches; extra branches are an add-on.
create or replace function public.eb_admin_set_plan(p_shop uuid, p_plan text, p_paid_until timestamptz, p_extra_branches int default 0) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_plan not in ('starter','standard','pro') then raise exception 'Plan must be starter, standard or pro'; end if;
  if p_plan <> 'pro' and coalesce(p_extra_branches, 0) > 0 then raise exception 'Extra branches are for the Pro plan'; end if;
  update public.eb_shop set plan = p_plan, paid_until = p_paid_until, extra_branches = case when p_plan = 'pro' then greatest(coalesce(p_extra_branches, 0), 0) else 0 end,
         branch_limit = case when p_plan = 'pro' then 2 + greatest(coalesce(p_extra_branches, 0), 0) else 1 end, updated_at = now()
   where id = p_shop;
  if not found then raise exception 'Shop not found'; end if;
  insert into public.eb_activity_log(shop_id, user_name, action, details)
  values (p_shop, 'Bazaarly', 'plan.set', jsonb_build_object('plan', p_plan, 'paid_until', p_paid_until, 'extra_branches', coalesce(p_extra_branches, 0)));
end $$;

-- The owner set a new password for a staff member (the password itself is never stored here)
create or replace function public.eb_log_password_set(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_name text;
begin
  if public.eb_role() is distinct from 'owner' then raise exception 'Only the owner can do this'; end if;
  select name into v_name from public.eb_staff where user_id = p_user and shop_id = public.eb_shop_id();
  if v_name is null then raise exception 'Staff not found'; end if;
  perform public.eb_log('staff.password_set', jsonb_build_object('name', v_name));
end $$;

revoke all on function public.eb_user_id_by_phone(text), public.eb_admin_set_plan(uuid,text,timestamptz,int) from public, anon, authenticated;
grant execute on function public.eb_user_id_by_phone(text), public.eb_admin_set_plan(uuid,text,timestamptz,int) to service_role;
revoke all on function public.eb_shop_writable(), public.eb_access(), public.eb_log_password_set(uuid) from public, anon;
grant execute on function public.eb_shop_writable(), public.eb_access(), public.eb_log_password_set(uuid) to authenticated;
revoke all on public.eb_trials from public, anon, authenticated;
grant all on public.eb_trials to service_role;
