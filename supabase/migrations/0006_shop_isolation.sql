-- Ease Bill · S1: keep every shop's data apart (decision 107). Run this LAST, after every other
-- migration, and again whenever a migration adds a table or function. Safe to run more than once.
--
-- How it works
--  • Every eb_ table has shop_id. eb_shop_id() is the shop the signed-in login is working in.
--  • Screens read tables directly: they only see rows of that shop.
--  • Every change goes through a function. Those functions run as the role eb_api, which
--    cannot get around row level security, so even a mistake inside a function can only ever
--    read or change rows of the caller's own shop, and new rows are stamped with that shop.
--  • Only a few functions run as the database owner because they must look past one shop:
--    who is signed in, creating and switching shops, the server-only email lookup, and the
--    public bill link (which finds the bill's shop from its secret link).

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
    if t = 'eb_user_shop' then
      execute format('create policy eb_read on public.%I for select to authenticated using (user_id = (select public.eb_uid()))', t);
    elsif t = 'eb_shop' then
      execute format('grant select, update on public.%I to eb_api', t);
      execute format('create policy eb_api_rw on public.%I for all to eb_api using (id = (select public.eb_shop_id())) with check (id = (select public.eb_shop_id()))', t);
      execute format('create policy eb_read on public.%I for select to authenticated using (id = (select public.eb_shop_id()))', t);
    else
      execute format('grant select, insert, update on public.%I to eb_api', t);
      execute format('create policy eb_api_rw on public.%I for all to eb_api using (shop_id = (select public.eb_shop_id())) with check (shop_id = (select public.eb_shop_id()))', t);
      if t = 'eb_staff' then
        execute format('create policy eb_read on public.%I for select to authenticated using (shop_id = (select public.eb_shop_id()) and (user_id = (select public.eb_uid()) or (select public.eb_role()) = ''owner''))', t);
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
    if f.prosecdef and f.proname not in ('eb_uid','eb_shop_id','eb_role','eb_staff_name','eb_create_shop','eb_my_shops',
                                         'eb_set_shop','eb_user_id_by_email','eb_public_bill') then
      execute format('alter function %s owner to eb_api', f.sig);
    end if;
  end loop;
end $$;
revoke all on function public.eb_link_staff(uuid,text,text), public.eb_set_staff_active(uuid,boolean) from public, anon;
grant execute on function public.eb_link_staff(uuid,text,text), public.eb_set_staff_active(uuid,boolean) to authenticated;
