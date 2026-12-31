'use client'
import { useEffect, useRef, useState } from 'react'
import { supabaseBrowser } from '@/lib/supabase-browser'
import { rs } from '@/lib/money'

type Pur = { code: string; label: string; metal: string; fineness_pct: number }
type Row = { item: string; gross_g: string; stone_g: string; less_g: string; purity: string; touch_pct: string }
const blank = (p?: Pur): Row => ({ item: '', gross_g: '', stone_g: '', less_g: '', purity: p?.code ?? '', touch_pct: p ? String(Number(p.fineness_pct)) : '' })

export default function OldGoldForm({ purities, defaultDeduction, phone: ph = '', name: nm = '', canRaise, onDone, onCancel }: {
  purities: Pur[]; defaultDeduction: number; phone?: string; name?: string; canRaise: boolean
  onDone: (v: { id: string; voucher_no: string; value: number }) => void; onCancel?: () => void
}) {
  const sb = useRef(supabaseBrowser()).current
  const [phone, setPhone] = useState(ph)
  const [name, setName] = useState(nm)
  const [metal, setMetal] = useState('gold')
  const firstPur = (m: string) => purities.find((p) => p.metal === m && p.code !== '24K' && p.code !== '999') ?? purities.find((p) => p.metal === m)
  const [rows, setRows] = useState<Row[]>([blank(firstPur('gold'))])
  const [ded, setDed] = useState(String(defaultDeduction || ''))
  const [less, setLess] = useState('')
  const [roundTo, setRoundTo] = useState('1')
  const [agreed, setAgreed] = useState('')
  const [notes, setNotes] = useState('')
  const [val, setVal] = useState<any>(null)
  const [vErr, setVErr] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (ph.length === 10 && !nm) sb.from('eb_customers').select('name').eq('phone', ph).maybeSingle().then(({ data }) => data?.name && setName(data.name))
  }, [ph, nm, sb])
  async function lookup(p: string) { setPhone(p); if (p.length === 10) { const { data } = await sb.from('eb_customers').select('name').eq('phone', p).maybeSingle(); if (data?.name && !name) setName(data.name) } }

  const input = () => ({ metal, deduction_pct: ded || 0, less_amount: less || 0, round_to: roundTo, lines: rows.filter((r) => r.gross_g) })
  useEffect(() => {
    if (!rows.some((r) => Number(r.gross_g) > 0)) { setVal(null); setVErr(''); return }
    const t = setTimeout(async () => {
      const { data, error } = await sb.rpc('eb_value_old_gold', { p: input() })
      if (error) { setVErr(error.message); setVal(null) } else { setVErr(''); setVal(data) }
    }, 200)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, ded, less, roundTo, metal])

  const setRow = (i: number, k: keyof Row, v: string) => setRows(rows.map((r, j) => {
    if (j !== i) return r
    if (k === 'purity') { const p = purities.find((x) => x.code === v); return { ...r, purity: v, touch_pct: p ? String(Number(p.fineness_pct)) : r.touch_pct } }
    return { ...r, [k]: v }
  }))
  const num = (v: string) => v.replace(/[^0-9.]/g, '')
  const agreedN = agreed ? Number(agreed) : null
  const over = val && agreedN != null && agreedN > Number(val.computed_value)

  async function save() {
    setErr(''); setBusy(true)
    const { data, error } = await sb.rpc('eb_take_old_gold', { p: { ...input(), phone, name, notes, agreed_value: agreed || '' } })
    setBusy(false)
    if (error) setErr(error.message); else onDone(data as any)
  }
  const mPur = purities.filter((p) => p.metal === metal)
  return (
    <div>
      {err && <div className="banner err" role="alert">{err}</div>}
      <div className="card">
        <div className="grid3">
          <div><label className="f" htmlFor="og-ph">Customer mobile</label><input id="og-ph" className="in num" inputMode="numeric" maxLength={10} value={phone} onChange={(e) => lookup(e.target.value.replace(/\D/g, ''))} /></div>
          <div><label className="f" htmlFor="og-nm">Name</label><input id="og-nm" className="in" value={name} onChange={(e) => setName(e.target.value)} /></div>
          <div><label className="f" htmlFor="og-m">Metal</label><select id="og-m" className="in" value={metal} onChange={(e) => { setMetal(e.target.value); setRows([blank(firstPur(e.target.value))]) }}>
            <option value="gold">Gold</option><option value="silver">Silver</option></select></div>
        </div>
        <table className="t num" style={{ marginTop: 16 }}>
          <thead><tr><th>Item</th><th>Gross g</th><th>Stone g</th><th>Less g</th><th>Purity</th><th>Touch %</th><th style={{ textAlign: 'right' }}>Net g</th><th style={{ textAlign: 'right' }}>Fine g</th><th style={{ textAlign: 'right' }}>Value</th><th></th></tr></thead>
          <tbody>{rows.map((r, i) => {
            const v = val?.lines?.find((x: any) => x.line_no === rows.slice(0, i + 1).filter((y) => y.gross_g).length && r.gross_g)
            return <tr key={i}>
              <td><input className="in" aria-label={`Item ${i + 1}`} placeholder="Old chain" value={r.item} onChange={(e) => setRow(i, 'item', e.target.value)} /></td>
              <td><input className="in" aria-label={`Gross g ${i + 1}`} inputMode="decimal" value={r.gross_g} onChange={(e) => setRow(i, 'gross_g', num(e.target.value))} style={{ width: 90 }} /></td>
              <td><input className="in" aria-label={`Stone g ${i + 1}`} inputMode="decimal" value={r.stone_g} onChange={(e) => setRow(i, 'stone_g', num(e.target.value))} style={{ width: 80 }} /></td>
              <td><input className="in" aria-label={`Less g ${i + 1}`} inputMode="decimal" value={r.less_g} onChange={(e) => setRow(i, 'less_g', num(e.target.value))} style={{ width: 80 }} /></td>
              <td><select className="in" aria-label={`Purity ${i + 1}`} value={r.purity} onChange={(e) => setRow(i, 'purity', e.target.value)} style={{ width: 110 }}>
                {mPur.map((p) => <option key={p.code} value={p.code}>{p.code}</option>)}<option value="">Other</option></select></td>
              <td><input className="in" aria-label={`Touch ${i + 1}`} inputMode="decimal" value={r.touch_pct} onChange={(e) => setRow(i, 'touch_pct', num(e.target.value))} style={{ width: 80 }} /></td>
              <td style={{ textAlign: 'right' }}>{v ? Number(v.net_g).toFixed(3) : ''}</td><td style={{ textAlign: 'right' }}>{v ? Number(v.fine_g).toFixed(3) : ''}</td>
              <td style={{ textAlign: 'right' }}>{v ? '₹' + rs(v.value) : ''}</td>
              <td>{rows.length > 1 && <button aria-label={`Remove piece ${i + 1}`} onClick={() => setRows(rows.filter((_, j) => j !== i))} style={{ border: 0, background: 'none', color: '#b9a', fontSize: 18, cursor: 'pointer' }}>×</button>}</td></tr>
          })}</tbody>
        </table>
        <button className="btn" style={{ marginTop: 10, padding: '6px 12px', fontSize: 13 }} onClick={() => setRows([...rows, blank(firstPur(metal))])}>+ Another piece</button>
        <div className="grid3" style={{ marginTop: 6 }}>
          <div><label className="f" htmlFor="og-ded">Deduction %</label><input id="og-ded" className="in num" inputMode="decimal" placeholder="0" value={ded} onChange={(e) => setDed(num(e.target.value))} /></div>
          <div><label className="f" htmlFor="og-less">Less ₹</label><input id="og-less" className="in num" inputMode="decimal" placeholder="0" value={less} onChange={(e) => setLess(num(e.target.value))} /></div>
          <div><label className="f" htmlFor="og-r">Round value down to</label><select id="og-r" className="in" value={roundTo} onChange={(e) => setRoundTo(e.target.value)}>{['1', '10', '50', '100'].map((x) => <option key={x} value={x}>₹{x}</option>)}</select></div>
        </div>
      </div>
      <div className="card num" style={{ marginTop: 14 }}>
        {vErr && <div className="banner err" style={{ marginBottom: 10 }}>{vErr}</div>}
        {val ? <>
          <div style={{ color: 'var(--muted)' }}>{Number(val.net_g).toFixed(3)} g net → <b style={{ color: 'var(--ink)' }}>{Number(val.fine_g).toFixed(3)} g fine</b> × ₹{rs(val.rate_per_g, 0)} ({val.purity} today) = ₹{rs(val.gross_value)}
            {Number(val.deduction) > 0 && <> − {Number(val.deduction_pct)}% (₹{rs(val.deduction)})</>}{Number(val.less_amount) > 0 && <> − ₹{rs(val.less_amount)}</>}</div>
          <div style={{ display: 'flex', alignItems: 'end', gap: 16, marginTop: 12 }}>
            <div><div style={{ color: 'var(--muted)', fontSize: 13 }}>Value</div><b style={{ fontSize: 28 }} data-testid="og-value">₹{rs(val.computed_value, 0)}</b></div>
            <div style={{ maxWidth: 240 }}><label className="f" htmlFor="og-ag" style={{ marginTop: 0 }}>Agreed value (optional)</label>
              <input id="og-ag" className="in" inputMode="decimal" value={agreed} onChange={(e) => setAgreed(num(e.target.value))} placeholder={rs(val.computed_value, 0)} /></div>
            <div style={{ flex: 1 }}><label className="f" htmlFor="og-n" style={{ marginTop: 0 }}>Notes</label><input id="og-n" className="in" value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
          </div>
          {over && !canRaise && <div className="banner warn" style={{ marginTop: 10, marginBottom: 0 }}>Only the owner or a manager can agree a value above ₹{rs(val.computed_value, 0)}.</div>}
        </> : <span style={{ color: 'var(--muted)' }}>Enter the gross weight to see the value.</span>}
      </div>
      <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 14 }}>
        {onCancel && <button className="btn" onClick={onCancel}>Cancel</button>}
        <button className="btn pri" disabled={!val || busy || (over && !canRaise) || phone.length !== 10 || !name.trim()} onClick={save}>{busy ? 'Saving…' : 'Make voucher'}</button>
      </div>
    </div>
  )
}
