-- Ease Bill · S1: keep every shop's data apart (decisions 107, 109). Its number makes it run LAST;
-- run it again whenever a migration adds a table or function. Safe to run more than once.
--
-- How it works
--  • Every eb_ table has shop_id. eb_shop_id() is the shop the signed-in login is working in.
--  • Screens read tables directly: they only see rows of that shop.
--  • Every change goes through a function. Those functions run as the role eb_api, which
--    cannot get around row level security, so even a mistake inside a function can only ever
--    read or change rows of the caller's own shop, and new rows are stamped with that shop.
--  • Counter records (stock, bills, bill numbers, day close, cash out) are also fenced by BRANCH:
--    functions only see and change the branch chosen in the top bar. Shared records (customers,
--    points, schemes, dues, old gold vouchers, items, rates) are for the whole shop.
--  • A few functions run as the database owner because they must look past one shop or one
--    branch; each names the shop on every query: who is signed in and their branch, creating a
--    shop, branches and staff, the server-only email lookup, the public bill link, dues across
--    branches, tag numbers across branches, stock transfers, the trial check, and the
--    server-only plan and mobile lookups, payments and reminders, the support-login check, letting
--    Bazaarly help, and the control centre's eb_cc_ functions (server only).

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'eb_api') then
    create role eb_api nologin noinherit;
  end if;
end $$;
do $$ begin execute format('grant eb_api to %I', current_user); end $$;   -- lets the owner hand functions to eb_api
grant usage, create on schema public to eb_api;

-- ── Tables ──────────────────────────────────────────────────────────
do $$ declare t text; pol record; begin
  for t in select tablename from pg_tables where schemaname = 'public' and tablename like 'eb\_%' loop
    execute format('alter table public.%I enable row level security', t);
    for pol in select policyname from pg_policies where schemaname = 'public' and tablename = t loop
      execute format('drop policy %I on public.%I', pol.policyname, t);
    end loop;
    execute format('revoke all on public.%I from anon, eb_api', t);
    execute format('revoke insert, update, delete, truncate on public.%I from authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    if t in ('eb_trials','eb_rzp_plans','eb_receipt_series','eb_reminders_sent','eb_cc_notes','eb_cc_requests','eb_help_tickets','eb_cc_deletions') then
      execute format('revoke all on public.%I from authenticated', t);   -- server only: no policy, so no rows for anyone else
    elsif t = 'eb_payments' then   -- written only by the server after Razorpay confirms; the owner reads their shop's
      execute format('create policy eb_read on public.%I for select to authenticated using (shop_id = (select public.eb_shop_id()) and (select public.eb_role()) = ''owner'')', t);
    elsif t = 'eb_user_branch' then
      execute format('create policy eb_read on public.%I for select to authenticated using (user_id = (select public.eb_uid()))', t);
    elsif t in ('eb_pieces','eb_bills','eb_bill_lines','eb_bill_payments','eb_bill_series','eb_day_closes','eb_cash_out') then
      execute format('grant select, insert, update on public.%I to eb_api', t);
      execute format('create policy eb_api_rw on public.%I for all to eb_api using (shop_id = (select public.eb_shop_id()) and branch_id = (select public.eb_branch_id())) with check (shop_id = (select public.eb_shop_id()) and branch_id = (select public.eb_branch_id()) and (select public.eb_shop_writable()))', t);
      execute format('create policy eb_read on public.%I for select to authenticated using (shop_id = (select public.eb_shop_id()) and (select public.eb_role()) is not null and (branch_id = (select public.eb_branch_id()) or ((select public.eb_branch_id()) is null and (select public.eb_all_branches()))))', t);
    elsif t = 'eb_shop' then
      execute format('grant select, update on public.%I to eb_api', t);
      execute format('create policy eb_api_rw on public.%I for all to eb_api using (id = (select public.eb_shop_id())) with check (id = (select public.eb_shop_id()) and (select public.eb_shop_writable()))', t);
      execute format('create policy eb_read on public.%I for select to authenticated using (id = (select public.eb_shop_id()))', t);
    else
      execute format('grant select, insert, update on public.%I to eb_api', t);
      if t = 'eb_daily_rates' then execute format('grant delete on public.%I to eb_api', t); end if;   -- a branch going back to the shop rate
      -- a read-only shop (trial or plan ended) cannot change anything, except switching staff off
      execute format('create policy eb_api_rw on public.%I for all to eb_api using (shop_id = (select public.eb_shop_id())) with check (shop_id = (select public.eb_shop_id())%s)', t,
        case when t in ('eb_staff','eb_activity_log') then '' else ' and (select public.eb_shop_writable())' end);
      if t = 'eb_staff' then
        execute format('create policy eb_read on public.%I for select to authenticated using (shop_id = (select public.eb_shop_id()) and (user_id = (select public.eb_uid()) or (select public.eb_role()) = ''owner''))', t);
      elsif t = 'eb_terms_agreed' then   -- written only by eb_record_terms; the owner reads their shop's
        execute format('create policy eb_read on public.%I for select to authenticated using (shop_id = (select public.eb_shop_id()) and (select public.eb_role()) = ''owner'')', t);
      elsif t = 'eb_activity_log' then
        execute format('create policy eb_read on public.%I for select to authenticated using (shop_id = (select public.eb_shop_id()) and (select public.eb_role()) in (''owner'',''manager''))', t);
      else
        execute format('create policy eb_read on public.%I for select to authenticated using (shop_id = (select public.eb_shop_id()) and (select public.eb_role()) is not null)', t);
      end if;
    end if;
  end loop;
end $$;

do $$ declare q text; begin
  for q in select sequencename from pg_sequences where schemaname = 'public' and sequencename like 'eb\_%' loop
    execute format('grant usage, select on sequence public.%I to eb_api, service_role', q);
  end loop;
end $$;

-- ── Functions ───────────────────────────────────────────────────────
do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig, p.proname, p.prosecdef from pg_proc p
            where p.pronamespace = 'public'::regnamespace and p.proname like 'eb\_%' loop
    execute format('grant execute on function %s to eb_api', f.sig);
    if f.prosecdef and f.proname not in ('eb_uid','eb_shop_id','eb_role','eb_staff_name','eb_all_branches','eb_branch_id','eb_need_branch',
        'eb_create_shop','eb_my_branches','eb_set_branch','eb_save_branch','eb_link_staff','eb_user_id_by_email','eb_public_bill',
        'eb_dues_balance','eb_tag_taken','eb_send_transfer','eb_receive_transfer','eb_cancel_transfer',
        'eb_shop_writable','eb_user_id_by_phone','eb_admin_set_plan','eb_check_staff_room','eb_record_payment','eb_apply_next_plans','eb_take_reminders',
        'eb_staff_live','eb_allow_help','eb_stop_help','eb_record_terms','eb_accept_terms','eb_deletion_warnings_due','eb_mark_deletion_warned')
        and f.proname not like 'eb\_cc\_%' then
      execute format('alter function %s owner to eb_api', f.sig);
    end if;
  end loop;
end $$;
revoke all on function public.eb_set_staff_active(uuid,boolean) from public, anon;
grant execute on function public.eb_set_staff_active(uuid,boolean) to authenticated;
-- the view runs as its owner and limits itself to the reader's shop
revoke all on public.eb_customer_summary from anon;
grant select on public.eb_customer_summary to authenticated;
