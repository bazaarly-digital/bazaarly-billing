-- Ease Bill · step 2: item names, pieces (stock), tag numbers.
-- Kept separate from the online store's product list for now (decision: step 2).
-- Safe to run more than once.

-- ── Item names: the group a piece belongs to ────────────────────────
create table if not exists public.eb_items (
  shop_id     uuid not null default public.eb_shop_id() references public.eb_shop(id) on delete restrict,
  id             uuid primary key default gen_random_uuid(),
  name           text not null check (length(trim(name)) between 1 and 60),
  category       text,
  hsn            text check (hsn is null or hsn ~ '^[0-9]{4,8}$'),
  gst_pct        numeric(5,2) not null default 3 check (gst_pct >= 0 and gst_pct <= 28),
  pricing        text not null check (pricing in ('weight','mrp')),
  purity_id      uuid references public.eb_purities(id) on delete restrict,
  making_type    text not null default 'per_g' check (making_type in ('per_g','fixed','pct')),
  making_value   numeric(12,2) not null default 0 check (making_value >= 0),
  va_pct         numeric(6,2) not null default 0 check (va_pct >= 0 and va_pct <= 100),
  barcode_prefix text not null check (barcode_prefix ~ '^[A-Z]{2,8}$'),
  next_seq       int not null default 1 check (next_seq > 0),
  active         boolean not null default true,
  created_at     timestamptz not null default now(),
  check (pricing = 'mrp' or purity_id is not null)
);
create unique index if not exists eb_items_name on public.eb_items(shop_id, name);
create unique index if not exists eb_items_prefix on public.eb_items(shop_id, barcode_prefix);

-- ── Pieces: one row per physical piece with its own tag ─────────────
create table if not exists public.eb_pieces (
  shop_id     uuid not null default public.eb_shop_id() references public.eb_shop(id) on delete restrict,
  id           uuid primary key default gen_random_uuid(),
  item_id      uuid not null references public.eb_items(id) on delete restrict,
  branch_id    uuid not null default public.eb_branch_id() references public.eb_branches(id),
  tag          text not null,
  old_tag      text,
  gross_g      numeric(10,3) check (gross_g is null or gross_g > 0),
  stone_g      numeric(10,3) not null default 0 check (stone_g >= 0),
  net_g        numeric(10,3) check (net_g is null or net_g > 0),
  stone_value  numeric(12,2) not null default 0 check (stone_value >= 0),
  va_pct       numeric(6,2) not null default 0 check (va_pct >= 0 and va_pct <= 100),
  making_type  text not null default 'per_g' check (making_type in ('per_g','fixed','pct')),
  making_value numeric(12,2) not null default 0 check (making_value >= 0),
  huid         text check (huid is null or huid ~ '^[A-Z0-9]{6}$'),
  mrp          numeric(12,2) check (mrp is null or mrp > 0),
  photo_url    text,
  notes        text,
  status       text not null default 'in_stock' check (status in ('in_stock','sold','removed','in_transit')),
  created_at   timestamptz not null default now(),
  created_by   uuid references auth.users(id) on delete set null,
  check (net_g is null or gross_g is null or net_g <= gross_g)
);
create unique index if not exists eb_pieces_tag on public.eb_pieces(shop_id, tag);
create unique index if not exists eb_pieces_huid_unique on public.eb_pieces(shop_id, huid) where huid is not null and status <> 'removed';
create index if not exists eb_pieces_shop on public.eb_pieces(shop_id, branch_id);
create index if not exists eb_pieces_item on public.eb_pieces(item_id);
create index if not exists eb_pieces_status on public.eb_pieces(status);
create index if not exists eb_pieces_old_tag on public.eb_pieces(old_tag);

create or replace function public.eb_can_manage_stock() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.eb_role(), '') in ('owner','manager')
$$;

-- Helpers to read a jsonb field as a clean value ('' means empty).
create or replace function public.eb_j_text(p jsonb, k text) returns text
language sql immutable as $$ select nullif(trim(p->>k), '') $$;
create or replace function public.eb_j_num(p jsonb, k text) returns numeric
language sql immutable as $$ select nullif(trim(p->>k), '')::numeric $$;

-- ── Save an item name (new when p.id is missing) ────────────────────
create or replace function public.eb_save_item(p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid := (public.eb_j_text(p,'id'))::uuid; v_old jsonb; v_new jsonb;
  v_pricing text := public.eb_j_text(p,'pricing');
begin
  if not public.eb_can_manage_stock() then raise exception 'Only the owner or a manager can change items'; end if;
  if v_pricing = 'mrp' then p := p || '{"purity_id": null, "va_pct": 0, "making_value": 0}'::jsonb; end if;
  if v_id is null then
    insert into public.eb_items(name, category, hsn, gst_pct, pricing, purity_id, making_type, making_value, va_pct, barcode_prefix)
    values (trim(p->>'name'), public.eb_j_text(p,'category'), public.eb_j_text(p,'hsn'), coalesce(public.eb_j_num(p,'gst_pct'),3),
            v_pricing, (public.eb_j_text(p,'purity_id'))::uuid, coalesce(public.eb_j_text(p,'making_type'),'per_g'),
            coalesce(public.eb_j_num(p,'making_value'),0), coalesce(public.eb_j_num(p,'va_pct'),0), upper(trim(p->>'barcode_prefix')))
    returning id into v_id;
    perform public.eb_log('item.added', jsonb_build_object('item_id', v_id, 'name', trim(p->>'name')));
  else
    select to_jsonb(i) - 'next_seq' - 'created_at' into v_old from public.eb_items i where id = v_id;
    if v_old is null then raise exception 'Item not found'; end if;
    update public.eb_items set name = trim(p->>'name'), category = public.eb_j_text(p,'category'), hsn = public.eb_j_text(p,'hsn'),
      gst_pct = coalesce(public.eb_j_num(p,'gst_pct'),3), pricing = v_pricing, purity_id = (public.eb_j_text(p,'purity_id'))::uuid,
      making_type = coalesce(public.eb_j_text(p,'making_type'),'per_g'), making_value = coalesce(public.eb_j_num(p,'making_value'),0),
      va_pct = coalesce(public.eb_j_num(p,'va_pct'),0), active = coalesce((p->>'active')::boolean, true)
    where id = v_id;  -- the barcode prefix never changes once tags are printed
    select to_jsonb(i) - 'next_seq' - 'created_at' into v_new from public.eb_items i where id = v_id;
    perform public.eb_log('item.changed', jsonb_build_object('item_id', v_id, 'name', v_new->>'name',
      'changes', (select coalesce(jsonb_object_agg(k, jsonb_build_object('old', v_old->k, 'new', v_new->k)), '{}')
                  from jsonb_object_keys(v_new) k where v_old->k is distinct from v_new->k)));
  end if;
  return v_id;
end $$;

-- Is a tag already used anywhere in the shop (any branch)? Tags are unique per shop.
create or replace function public.eb_tag_taken(p_tag text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.eb_pieces where shop_id = public.eb_shop_id() and tag = p_tag)
$$;

-- ── Add a piece: tag number comes from the item's prefix ────────────
create or replace function public.eb_add_piece(p jsonb) returns table(id uuid, tag text)
language plpgsql security definer set search_path = public as $$
declare v_item public.eb_items; v_seq int; v_tag text; v_id uuid;
  v_gross numeric := public.eb_j_num(p,'gross_g'); v_stone numeric := coalesce(public.eb_j_num(p,'stone_g'),0);
  v_net numeric := public.eb_j_num(p,'net_g');
begin
  if not public.eb_can_manage_stock() then raise exception 'Only the owner or a manager can add stock'; end if;
  perform public.eb_need_branch();
  select * into v_item from public.eb_items where eb_items.id = (p->>'item_id')::uuid and active for update;
  if v_item.id is null then raise exception 'Pick an item name'; end if;
  if v_item.pricing = 'weight' then
    if v_gross is null then raise exception 'Enter the gross weight'; end if;
    v_net := coalesce(v_net, v_gross - v_stone);
    if v_net <= 0 then raise exception 'Net weight must be more than 0'; end if;
    if v_net > v_gross then raise exception 'Net weight cannot be more than gross weight'; end if;
  elsif public.eb_j_num(p,'mrp') is null then raise exception 'Enter the MRP';
  end if;
  update public.eb_items set next_seq = next_seq + 1 where eb_items.id = v_item.id returning next_seq - 1 into v_seq;
  v_tag := v_item.barcode_prefix || lpad(v_seq::text, 4, '0');
  while public.eb_tag_taken(v_tag) loop   -- e.g. imported tags, or a tag now in another branch
    update public.eb_items set next_seq = next_seq + 1 where eb_items.id = v_item.id returning next_seq - 1 into v_seq;
    v_tag := v_item.barcode_prefix || lpad(v_seq::text, 4, '0');
  end loop;
  insert into public.eb_pieces(item_id, tag, old_tag, gross_g, stone_g, net_g, stone_value, va_pct, making_type, making_value, huid, mrp, notes, created_by)
  values (v_item.id, v_tag, public.eb_j_text(p,'old_tag'),
    case when v_item.pricing='weight' then v_gross end, case when v_item.pricing='weight' then v_stone else 0 end,
    case when v_item.pricing='weight' then v_net end, coalesce(public.eb_j_num(p,'stone_value'),0),
    case when v_item.pricing='weight' then coalesce(public.eb_j_num(p,'va_pct'), v_item.va_pct) else 0 end,
    coalesce(public.eb_j_text(p,'making_type'), v_item.making_type),
    case when v_item.pricing='weight' then coalesce(public.eb_j_num(p,'making_value'), v_item.making_value) else 0 end,
    upper(public.eb_j_text(p,'huid')), case when v_item.pricing='mrp' then public.eb_j_num(p,'mrp') end,
    public.eb_j_text(p,'notes'), public.eb_uid())
  returning eb_pieces.id into v_id;
  perform public.eb_log('piece.added', jsonb_build_object('piece_id', v_id, 'tag', v_tag, 'item', v_item.name, 'net_g', v_net));
  return query select v_id, v_tag;
end $$;

-- ── Change a piece. Weight, VA and making changes are logged old → new.
create or replace function public.eb_update_piece(p_id uuid, p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare v_old jsonb; v_new jsonb; v_status text;
begin
  if not public.eb_can_manage_stock() then raise exception 'Only the owner or a manager can change stock'; end if;
  select status, to_jsonb(x) into v_status, v_old from public.eb_pieces x where id = p_id for update;
  if v_old is null then raise exception 'Piece not found'; end if;
  if v_status <> 'in_stock' then raise exception 'Only pieces in stock can be changed'; end if;
  update public.eb_pieces set
    old_tag = public.eb_j_text(p,'old_tag'), gross_g = public.eb_j_num(p,'gross_g'), stone_g = coalesce(public.eb_j_num(p,'stone_g'),0),
    net_g = public.eb_j_num(p,'net_g'), stone_value = coalesce(public.eb_j_num(p,'stone_value'),0),
    va_pct = coalesce(public.eb_j_num(p,'va_pct'),0), making_type = coalesce(public.eb_j_text(p,'making_type'),'per_g'),
    making_value = coalesce(public.eb_j_num(p,'making_value'),0), huid = upper(public.eb_j_text(p,'huid')),
    mrp = public.eb_j_num(p,'mrp'), notes = public.eb_j_text(p,'notes')
  where id = p_id;
  select to_jsonb(x) into v_new from public.eb_pieces x where id = p_id;
  perform public.eb_log('piece.changed', jsonb_build_object('piece_id', p_id, 'tag', v_new->>'tag',
    'changes', (select coalesce(jsonb_object_agg(k, jsonb_build_object('old', v_old->k, 'new', v_new->k)), '{}')
                from jsonb_object_keys(v_new) k where v_old->k is distinct from v_new->k)));
end $$;

-- ── Remove a piece from stock (kept, marked removed, reason logged) ─
create or replace function public.eb_remove_piece(p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare v_tag text;
begin
  if not public.eb_can_manage_stock() then raise exception 'Only the owner or a manager can remove stock'; end if;
  if length(trim(coalesce(p_reason,''))) < 3 then raise exception 'Give a reason'; end if;
  update public.eb_pieces set status = 'removed' where id = p_id and status = 'in_stock' returning tag into v_tag;
  if v_tag is null then raise exception 'Only pieces in stock can be removed'; end if;
  perform public.eb_log('piece.removed', jsonb_build_object('piece_id', p_id, 'tag', v_tag, 'reason', trim(p_reason)));
end $$;

-- ── Row level security: staff read, writes only through the functions
alter table public.eb_items  enable row level security;
alter table public.eb_pieces enable row level security;
drop policy if exists eb_items_read on public.eb_items;
create policy eb_items_read on public.eb_items for select to authenticated using (public.eb_role() is not null);
drop policy if exists eb_pieces_read on public.eb_pieces;
create policy eb_pieces_read on public.eb_pieces for select to authenticated using (public.eb_role() is not null);

revoke all on public.eb_items, public.eb_pieces from anon;
revoke insert, update, delete on public.eb_items, public.eb_pieces from authenticated;
grant select on public.eb_items, public.eb_pieces to authenticated;
grant all on public.eb_items, public.eb_pieces to service_role;
revoke all on function public.eb_save_item(jsonb), public.eb_add_piece(jsonb), public.eb_update_piece(uuid,jsonb),
  public.eb_remove_piece(uuid,text) from public, anon;
grant execute on function public.eb_save_item(jsonb), public.eb_add_piece(jsonb), public.eb_update_piece(uuid,jsonb),
  public.eb_remove_piece(uuid,text), public.eb_can_manage_stock() to authenticated;
