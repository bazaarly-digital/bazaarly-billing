import Link from 'next/link'
import { requireStaff } from '@/lib/staff'
import { supabaseServer } from '@/lib/supabase-server'
import { purityName } from '@/lib/format'
import { g3, makingText, toNum, ITEM_NUMS, PIECE_NUMS, type Item, type Piece } from '@/lib/stock'
import type { Purity } from '@/lib/rates'
import LabelPicker from './LabelPicker'

export const dynamic = 'force-dynamic'

export default async function StockPage({ searchParams }: { searchParams: { q?: string; item?: string; status?: string } }) {
  const staff = await requireStaff()
  const sb = supabaseServer()
  const status = ['in_stock', 'sold', 'removed', 'all'].includes(searchParams.status ?? '') ? searchParams.status! : 'in_stock'
  const q = (searchParams.q ?? '').trim().toUpperCase().replace(/[^A-Z0-9 ]/g, '')
  const [{ data: items }, { data: purities }] = await Promise.all([
    sb.from('eb_items').select('*').order('name'),
    sb.from('eb_purities').select('*').order('sort'),
  ])
  let query = sb.from('eb_pieces').select('*').order('created_at', { ascending: false }).limit(500)
  if (status !== 'all') query = query.eq('status', status)
  if (searchParams.item) query = query.eq('item_id', searchParams.item)
  if (q) {
    const itemIds = (items ?? []).filter((i) => i.name.toUpperCase().includes(q)).map((i) => i.id)
    query = query.or([`tag.ilike.%${q}%`, `huid.ilike.%${q}%`, `old_tag.ilike.%${q}%`, itemIds.length ? `item_id.in.(${itemIds.join(',')})` : ''].filter(Boolean).join(','))
  }
  const { data: pieces } = await query
  const its = (items ?? []).map((i) => toNum(i, ITEM_NUMS)) as Item[]
  const ps = (pieces ?? []).map((p) => toNum(p, PIECE_NUMS)) as Piece[]
  const pur = (purities ?? []) as Purity[]
  const itemOf = (id: string) => its.find((i) => i.id === id)
  const canEdit = staff.role !== 'cashier'

  // Totals of what is in stock, by purity (all in-stock pieces, not only the filtered list)
  const { data: all } = await sb.from('eb_pieces').select('item_id,net_g,gross_g').eq('status', 'in_stock')
  const totals = new Map<string, { label: string; count: number; net: number }>()
  for (const p of all ?? []) {
    const it = itemOf(p.item_id); const pu = pur.find((x) => x.id === it?.purity_id)
    const key = pu ? pu.id : 'mrp'; const label = pu ? purityName(pu) : 'Fixed price (MRP)'
    const t = totals.get(key) ?? { label, count: 0, net: 0 }; t.count++; t.net += Number(p.net_g ?? 0); totals.set(key, t)
  }

  return (
    <>
      <div style={{ display: 'flex', alignItems: 'end', gap: 12, marginBottom: 16, flexWrap: 'wrap' }}>
        <div><h1>Stock</h1><p className="sub" style={{ marginBottom: 0 }}>Every piece with its own tag. {canEdit ? 'Add pieces, change them, or print tags.' : 'Only the owner or a manager can change stock.'}</p></div>
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
          <Link className="btn" href="/stock/items">Item names</Link>
          <Link className="btn" href="/stock/transfers">Transfers</Link>
          {canEdit && <Link className="btn pri" href="/stock/new">+ New piece</Link>}
        </div>
      </div>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 16 }} className="num">
        {[...totals.values()].map((t) => (
          <div key={t.label} className="card" style={{ padding: '12px 16px', minWidth: 170 }}>
            <div style={{ color: 'var(--muted)', fontSize: 12.5 }}>{t.label}</div>
            <b style={{ fontSize: 18 }}>{t.count} {t.count === 1 ? "pc" : "pcs"}</b>{t.net > 0 && <span style={{ color: 'var(--muted)' }}> · {t.net.toFixed(3)} g net</span>}
          </div>))}
        {totals.size === 0 && <div className="card" style={{ color: 'var(--muted)' }}>No stock yet.</div>}
      </div>
      <form className="card" style={{ display: 'flex', gap: 10, marginBottom: 14, padding: 12 }}>
        <input className="in" name="q" defaultValue={searchParams.q} placeholder="Search tag, item name, HUID or old tag" aria-label="Search stock" style={{ flex: 2 }} />
        <select className="in" name="item" defaultValue={searchParams.item ?? ''} aria-label="Item name" style={{ flex: 1 }}>
          <option value="">All item names</option>{its.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
        </select>
        <select className="in" name="status" defaultValue={status} aria-label="Status" style={{ flex: 1 }}>
          <option value="in_stock">In stock</option><option value="sold">Sold</option><option value="removed">Removed</option><option value="all">All</option>
        </select>
        <button className="btn pri">Search</button>
      </form>
      <LabelPicker pieceIds={ps.filter((p) => p.status === 'in_stock').map((p) => p.id)}>
        <table className="t num">
          <thead><tr><th style={{ width: 30 }}></th><th>Tag</th><th>Item</th><th>Purity</th><th>Gross g</th><th>Net g</th><th>VA</th><th>Making</th><th>Stones</th><th>HUID</th><th>Status</th></tr></thead>
          <tbody>{ps.map((p) => {
            const it = itemOf(p.item_id); const pu = pur.find((x) => x.id === it?.purity_id)
            return (
              <tr key={p.id}>
                <td>{p.status === 'in_stock' && <input type="checkbox" name="label" value={p.id} aria-label={`Select ${p.tag}`} />}</td>
                <td><Link href={`/stock/${p.id}`}><b>{p.tag}</b></Link>{p.old_tag && <div style={{ color: 'var(--muted)', fontSize: 12 }}>old {p.old_tag}</div>}</td>
                <td>{it?.name}</td><td>{pu ? pu.code : 'MRP'}</td><td>{g3(p.gross_g)}</td><td>{g3(p.net_g)}</td>
                <td>{it?.pricing === 'mrp' ? '—' : `${p.va_pct}%`}</td><td>{it?.pricing === 'mrp' ? `MRP ₹${Number(p.mrp).toLocaleString("en-IN")}` : makingText(p.making_type, p.making_value)}</td>
                <td>{p.stone_value ? `₹${p.stone_value.toLocaleString("en-IN")}` : "—"}</td><td>{p.huid ?? '—'}</td>
                <td><span className="tag" style={p.status === 'in_stock' ? {} : { background: '#f3e9ec', color: 'var(--maroon)' }}>{p.status === 'in_stock' ? 'In stock' : p.status === 'sold' ? 'Sold' : 'Removed'}</span></td>
              </tr>)
          })}
          {ps.length === 0 && <tr><td colSpan={11} style={{ color: 'var(--muted)' }}>No pieces match.</td></tr>}</tbody>
        </table>
      </LabelPicker>
    </>
  )
}
