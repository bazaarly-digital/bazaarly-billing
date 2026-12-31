-- Ease Bill · branches: moving stock from one branch to another (decision 109).
-- A piece is "in transit" from the moment it is sent until the receiving branch accepts it.
-- Safe to run more than once.

create table if not exists public.eb_transfers (
  shop_id      uuid not null default public.eb_shop_id() references public.eb_shop(id) on delete restrict,
  id           uuid primary key default gen_random_uuid(),
  transfer_no  int not null,
  from_branch  uuid not null references public.eb_branches(id),
  to_branch    uuid not null references public.eb_branches(id),
  status       text not null default 'sent' check (status in ('sent','received','cancelled')),
  pieces       int not null,
  net_g        numeric(12,3) not null default 0,
  note         text,
  sent_at      timestamptz not null default now(), sent_by_name text,
  received_at  timestamptz, received_by_name text,
  cancelled_reason text, cancelled_by_name text,
  check (from_branch <> to_branch)
);
create unique index if not exists eb_transfers_no on public.eb_transfers(shop_id, transfer_no);

create table if not exists public.eb_transfer_lines (
  shop_id     uuid not null default public.eb_shop_id() references public.eb_shop(id) on delete restrict,
  id          bigserial primary key,
  transfer_id uuid not null references public.eb_transfers(id) on delete restrict,
  piece_id    uuid not null references public.eb_pieces(id) on delete restrict,
  tag         text not null,
  net_g       numeric(10,3)
);

-- These three move pieces across branches, which the per-branch fence would not allow,
-- so they run as the database owner and check the shop and branch on every query.

-- Send pieces (by tag) from the branch in the top bar to another branch. Owner or manager.
create or replace function public.eb_send_transfer(p_to uuid, p_tags text[], p_note text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_shop uuid := public.eb_shop_id(); v_from uuid; v_id uuid; v_t text; v_p public.eb_pieces; v_n int := 0; v_g numeric := 0;
  v_tags text[];
begin
  if coalesce(public.eb_role(), '') not in ('owner','manager') then raise exception 'Only the owner or a manager can send stock'; end if;
  v_from := public.eb_need_branch();
  perform public.eb_shop_writable();
  if p_to is null or p_to = v_from or not exists (select 1 from public.eb_branches where id = p_to and shop_id = v_shop and active) then
    raise exception 'Pick the branch to send to';
  end if;
  select array_agg(distinct upper(trim(x))) into v_tags from unnest(coalesce(p_tags, '{}')) x where trim(x) <> '';
  if coalesce(array_length(v_tags, 1), 0) = 0 then raise exception 'Scan or type at least one tag'; end if;
  if array_length(v_tags, 1) > 500 then raise exception 'Send up to 500 pieces at a time'; end if;
  insert into public.eb_transfers(shop_id, transfer_no, from_branch, to_branch, pieces, note, sent_by_name)
  values (v_shop, coalesce((select max(transfer_no) from public.eb_transfers where shop_id = v_shop), 0) + 1, v_from, p_to,
          array_length(v_tags, 1), nullif(trim(p_note), ''), public.eb_staff_name())
  returning id into v_id;
  foreach v_t in array v_tags loop
    select * into v_p from public.eb_pieces where shop_id = v_shop and tag = v_t for update;
    if v_p.id is null then raise exception 'Tag % not found', v_t; end if;
    if v_p.branch_id <> v_from then raise exception 'Tag % is not in this branch', v_t; end if;
    if v_p.status <> 'in_stock' then raise exception 'Tag % is not in stock (%)', v_t, replace(v_p.status, '_', ' '); end if;
    update public.eb_pieces set status = 'in_transit' where id = v_p.id;
    insert into public.eb_transfer_lines(shop_id, transfer_id, piece_id, tag, net_g) values (v_shop, v_id, v_p.id, v_p.tag, v_p.net_g);
    v_n := v_n + 1; v_g := v_g + coalesce(v_p.net_g, 0);
  end loop;
  update public.eb_transfers set net_g = v_g where id = v_id;
  perform public.eb_log('transfer.sent', jsonb_build_object('transfer_id', v_id, 'pieces', v_n, 'net_g', v_g,
    'to', (select name from public.eb_branches where id = p_to)));
  return v_id;
end $$;

-- The receiving branch accepts: the pieces become its stock. Any staff of that branch.
create or replace function public.eb_receive_transfer(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_shop uuid := public.eb_shop_id(); v_b uuid; t public.eb_transfers;
begin
  if public.eb_role() is null then raise exception 'Please sign in as Ease Bill staff'; end if;
  v_b := public.eb_need_branch();
  perform public.eb_shop_writable();
  select * into t from public.eb_transfers where id = p_id and shop_id = v_shop for update;
  if t.id is null then raise exception 'Transfer not found'; end if;
  if t.to_branch <> v_b then raise exception 'This transfer is for another branch'; end if;
  if t.status <> 'sent' then raise exception 'This transfer is already %', t.status; end if;
  update public.eb_pieces set branch_id = v_b, status = 'in_stock'
   where shop_id = v_shop and status = 'in_transit' and id in (select piece_id from public.eb_transfer_lines where transfer_id = t.id and shop_id = v_shop);
  update public.eb_transfers set status = 'received', received_at = now(), received_by_name = public.eb_staff_name() where id = t.id;
  perform public.eb_log('transfer.received', jsonb_build_object('transfer_id', t.id, 'transfer_no', t.transfer_no, 'pieces', t.pieces,
    'from', (select name from public.eb_branches where id = t.from_branch)));
end $$;

-- The sending branch takes it back before it is received. Owner or manager.
create or replace function public.eb_cancel_transfer(p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare v_shop uuid := public.eb_shop_id(); v_b uuid; t public.eb_transfers;
begin
  if coalesce(public.eb_role(), '') not in ('owner','manager') then raise exception 'Only the owner or a manager can cancel a transfer'; end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'Give a reason'; end if;
  v_b := public.eb_need_branch();
  perform public.eb_shop_writable();
  select * into t from public.eb_transfers where id = p_id and shop_id = v_shop for update;
  if t.id is null then raise exception 'Transfer not found'; end if;
  if t.from_branch <> v_b then raise exception 'Only the sending branch can cancel this transfer'; end if;
  if t.status <> 'sent' then raise exception 'This transfer is already %', t.status; end if;
  update public.eb_pieces set status = 'in_stock'
   where shop_id = v_shop and branch_id = v_b and status = 'in_transit'
     and id in (select piece_id from public.eb_transfer_lines where transfer_id = t.id and shop_id = v_shop);
  update public.eb_transfers set status = 'cancelled', cancelled_reason = trim(p_reason), cancelled_by_name = public.eb_staff_name() where id = t.id;
  perform public.eb_log('transfer.cancelled', jsonb_build_object('transfer_id', t.id, 'transfer_no', t.transfer_no, 'reason', trim(p_reason)));
end $$;

do $$ declare t text; begin
  foreach t in array array['eb_transfers','eb_transfer_lines'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_no_delete', t);
    execute format('create trigger %I before delete on public.%I for each row execute function public.eb_no_delete()', t || '_no_delete', t);
  end loop;
end $$;
revoke all on function public.eb_send_transfer(uuid,text[],text), public.eb_receive_transfer(uuid), public.eb_cancel_transfer(uuid,text) from public, anon;
grant execute on function public.eb_send_transfer(uuid,text[],text), public.eb_receive_transfer(uuid), public.eb_cancel_transfer(uuid,text) to authenticated;
