'use client'
import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { supabaseBrowser } from '@/lib/supabase-browser'
import { purityName } from '@/lib/format'
import { MAKING_LABEL, type Item, type Piece } from '@/lib/stock'
import type { Purity } from '@/lib/rates'

type F = Record<string, string>
const fromPiece = (p?: Piece): F => ({
  item_id: p?.item_id ?? '', old_tag: p?.old_tag ?? '', gross_g: p?.gross_g?.toString() ?? '', stone_g: p ? String(p.stone_g || '') : '',
  net_g: p?.net_g?.toString() ?? '', stone_value: p ? String(p.stone_value || '') : '', va_pct: p ? String(p.va_pct) : '',
  making_type: p?.making_type ?? 'per_g', making_value: p ? String(p.making_value) : '', huid: p?.huid ?? '', mrp: p?.mrp?.toString() ?? '', notes: p?.notes ?? '',
})
const dec = (v: string, dp = 3) => { const c = v.replace(/[^0-9.]/g, ''); const [a, b] = c.split('.'); return b === undefined ? a : `${a}.${b.slice(0, dp)}` }

export default function PieceForm({ items, purities, piece, readOnly }: { items: Item[]; purities: Purity[]; piece?: Piece; readOnly?: boolean }) {
  const router = useRouter()
  const [f, setF] = useState<F>(fromPiece(piece))
  const [netTouched, setNetTouched] = useState(!!piece)
  const [msg, setMsg] = useState<{ ok: boolean; text: string; tag?: string; id?: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const item = items.find((i) => i.id === f.item_id)
  const purity = purities.find((p) => p.id === item?.purity_id)
  const weight = item?.pricing !== 'mrp'
  const autoNet = useMemo(() => { const g = Number(f.gross_g), s = Number(f.stone_g || 0); return g > 0 ? Math.max(0, g - s).toFixed(3) : '' }, [f.gross_g, f.stone_g])
  const net = netTouched ? f.net_g : autoNet

  function set(k: string, v: string) { setF((o) => ({ ...o, [k]: v })) }
  function pickItem(id: string) {
    const it = items.find((i) => i.id === id)
    setF((o) => ({ ...o, item_id: id, va_pct: it ? String(it.va_pct) : '', making_type: it?.making_type ?? 'per_g', making_value: it ? String(it.making_value) : '' }))
  }

  async function save(e: React.FormEvent, again = false) {
    e.preventDefault(); setBusy(true); setMsg(null)
    const p = { ...f, net_g: weight ? net : '' }
    const sb = supabaseBrowser()
    const res = piece ? await sb.rpc('eb_update_piece', { p_id: piece.id, p }) : await sb.rpc('eb_add_piece', { p })
    setBusy(false)
    if (res.error) {
      const m = res.error.message
      setMsg({ ok: false, text: m.includes('huid_unique') ? 'That HUID is already on another piece.' : m.includes('huid_check') ? 'HUID must be 6 letters or numbers.' : m.includes('net_g') && m.includes('check') ? 'Net weight cannot be more than gross weight.' : m })
      return
    }
    if (piece) { setMsg({ ok: true, text: 'Saved. Changes are in the activity log.' }); router.refresh(); return }
    const row = (res.data as { id: string; tag: string }[])[0]
    setMsg({ ok: true, text: `Saved as tag ${row.tag}.`, tag: row.tag, id: row.id })
    if (again) { setF((o) => ({ ...o, old_tag: '', gross_g: '', stone_g: '', net_g: '', stone_value: '', huid: '', mrp: '', notes: '' })); setNetTouched(false) }
    router.refresh()
  }

  const inp = (k: string, label: string, opts: { dp?: number; ph?: string; upper?: boolean; max?: number } = {}) => (
    <div><label className="f" htmlFor={`p-${k}`}>{label}</label>
      <input id={`p-${k}`} className="in num" disabled={readOnly} inputMode={opts.upper ? 'text' : 'decimal'} placeholder={opts.ph} maxLength={opts.max}
        value={k === 'net_g' ? net : f[k]} onChange={(e) => {
          const v = opts.upper ? e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') : opts.dp === undefined ? e.target.value : dec(e.target.value, opts.dp)
          if (k === 'net_g') { setNetTouched(true); set('net_g', v) } else set(k, v)
        }} /></div>)

  return (
    <form onSubmit={(e) => save(e)} className="card" style={{ maxWidth: 820 }}>
      {msg && <div className={`banner ${msg.ok ? 'ok' : 'err'}`} role="status" style={{ justifyContent: 'space-between' }}>
        <span>{msg.text}</span>
        {msg.id && <span style={{ display: 'flex', gap: 8 }}><a className="btn" style={{ padding: '5px 10px', fontSize: 13 }} href={`/labels?ids=${msg.id}`} target="_blank">Print tag</a><Link className="btn" style={{ padding: '5px 10px', fontSize: 13 }} href={`/stock/${msg.id}`}>Open</Link></span>}
      </div>}
      <label className="f" htmlFor="p-item">Item name</label>
      <div style={{ display: 'flex', gap: 10 }}>
        <select id="p-item" className="in" required disabled={!!piece} value={f.item_id} onChange={(e) => pickItem(e.target.value)}>
          <option value="">Pick an item name…</option>
          {items.filter((i) => i.active || i.id === f.item_id).map((i) => <option key={i.id} value={i.id}>{i.name} · {i.pricing === 'mrp' ? 'MRP' : purityName(purities.find((p) => p.id === i.purity_id) ?? { metal: '', code: '' })} · {i.barcode_prefix}</option>)}
        </select>
        {!piece && <Link className="btn" href="/stock/items" style={{ whiteSpace: 'nowrap' }}>+ New item name</Link>}
      </div>
      {item && <>
        <div style={{ fontSize: 12.5, color: 'var(--muted)', marginTop: 8 }}>
          {piece ? <>Tag <b>{piece.tag}</b></> : <>Next tag: <b>{item.barcode_prefix}{String(item.next_seq).padStart(4, '0')}</b></>} · {weight ? `${purity ? purityName(purity) : ''} · priced by weight` : 'fixed price, GST included'} · GST {item.gst_pct}%
        </div>
        {weight ? <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 10 }}>
            {inp('gross_g', 'Gross weight (g)', { dp: 3, ph: '0.000' })}{inp('stone_g', 'Stone weight (g)', { dp: 3, ph: '0.000' })}
            {inp('net_g', 'Net weight (g)', { dp: 3, ph: 'gross − stone' })}{inp('stone_value', 'Stone value (₹)', { dp: 2, ph: '0' })}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 10 }}>
            {inp('va_pct', 'VA %', { dp: 2 })}
            <div><label className="f" htmlFor="p-mt">Making</label><select id="p-mt" className="in" disabled={readOnly} value={f.making_type} onChange={(e) => set('making_type', e.target.value)}>{Object.entries(MAKING_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
            {inp('making_value', 'Making value', { dp: 2 })}{inp('huid', 'HUID (6 characters)', { upper: true, max: 6, ph: 'e.g. 7KX29Q' })}
          </div>
          {Number(f.va_pct) > 0 && Number(net) > 0 && <div style={{ fontSize: 12.5, color: 'var(--muted)', marginTop: 8 }} className="num">VA works out to {(Number(net) * Number(f.va_pct) / 100).toFixed(3)} g on {Number(net).toFixed(3)} g net.</div>}
        </> : <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 10 }}>{inp('mrp', 'MRP (₹, GST included)', { dp: 2 })}{inp('gross_g', 'Weight (g, optional)', { dp: 3 })}</div>}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 3fr', gap: 10 }}>
          {inp('old_tag', 'Old tag (from old software)', { ph: 'optional' })}{inp('notes', 'Notes', { ph: 'optional' })}
        </div>
        {!readOnly && <div style={{ display: 'flex', gap: 8, marginTop: 18, justifyContent: 'flex-end' }}>
          {!piece && <button type="button" className="btn" disabled={busy} onClick={(e) => save(e as unknown as React.FormEvent, true)}>Save &amp; add another</button>}
          <button className="btn pri" disabled={busy}>{busy ? 'Saving…' : piece ? 'Save changes' : 'Save piece'}</button>
        </div>}
      </>}
    </form>
  )
}
