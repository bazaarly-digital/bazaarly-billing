import Link from 'next/link'
import { notFound } from 'next/navigation'
import { requireStaff } from '@/lib/staff'
import { supabaseServer } from '@/lib/supabase-server'
import { toNum, ITEM_NUMS, PIECE_NUMS, type Item, type Piece } from '@/lib/stock'
import type { Purity } from '@/lib/rates'
import PieceForm from '../PieceForm'
import RemovePiece from './RemovePiece'

export const dynamic = 'force-dynamic'

const FIELD: Record<string, string> = { gross_g: 'Gross g', stone_g: 'Stone g', net_g: 'Net g', stone_value: 'Stone ₹', va_pct: 'VA %', making_type: 'Making type', making_value: 'Making', huid: 'HUID', mrp: 'MRP', old_tag: 'Old tag', notes: 'Notes', status: 'Status' }

export default async function PiecePage({ params }: { params: { id: string } }) {
  const staff = await requireStaff()
  if (!/^[0-9a-f-]{36}$/.test(params.id)) notFound()
  const sb = supabaseServer()
  const { data: p } = await sb.from('eb_pieces').select('*').eq('id', params.id).maybeSingle()
  if (!p) notFound()
  const piece = toNum(p, PIECE_NUMS) as Piece
  const [{ data: items }, { data: purities }, { data: log }] = await Promise.all([
    sb.from('eb_items').select('*').eq('id', piece.item_id), sb.from('eb_purities').select('*').order('sort'),
    sb.from('eb_activity_log').select('id,at,user_name,action,details').eq('details->>piece_id', piece.id).order('id', { ascending: false })])
  const canEdit = staff.role !== 'cashier' && piece.status === 'in_stock'
  return (
    <>
      <p style={{ marginBottom: 6 }}><Link href="/stock">← Stock</Link></p>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <h1>{piece.tag} · {items?.[0]?.name}</h1>
        <span className="tag">{piece.status === 'in_stock' ? 'In stock' : piece.status === 'sold' ? 'Sold' : 'Removed'}</span>
        {piece.status === 'in_stock' && <a className="btn" style={{ marginLeft: 'auto' }} href={`/labels?ids=${piece.id}`} target="_blank">Print tag</a>}
      </div>
      <p className="sub">{canEdit ? 'Every change to weight, VA, making or HUID is saved in the activity log.' : piece.status === 'in_stock' ? 'Only the owner or a manager can change this piece.' : 'This piece is no longer in stock, so it cannot be changed.'}</p>
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,820px) minmax(0,1fr)', gap: 24 }}>
        <div>
          <PieceForm items={(items ?? []).map((i) => toNum(i, ITEM_NUMS)) as Item[]} purities={(purities ?? []) as Purity[]} piece={piece} readOnly={!canEdit} />
          {canEdit && <RemovePiece id={piece.id} tag={piece.tag} />}
        </div>
        {staff.role !== 'cashier' && <div className="card" style={{ alignSelf: 'start' }}>
          <b>History of this piece</b>
          <table className="t" style={{ marginTop: 8 }}><tbody>{(log ?? []).map((l) => {
            const d = l.details as any
            const what = l.action === 'piece.added' ? 'Added to stock' : l.action === 'piece.removed' ? `Removed: ${d.reason}`
              : 'Changed ' + Object.entries(d.changes ?? {}).filter(([k]) => FIELD[k]).map(([k, v]: any) => `${FIELD[k]} ${v.old ?? '—'} → ${v.new ?? '—'}`).join(', ')
            return <tr key={l.id}><td style={{ whiteSpace: 'nowrap', color: 'var(--muted)' }}>{new Date(l.at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</td><td>{l.user_name}</td><td>{what}</td></tr>
          })}</tbody></table>
        </div>}
      </div>
    </>
  )
}
