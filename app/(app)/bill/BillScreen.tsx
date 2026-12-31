'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { supabaseBrowser } from '@/lib/supabase-browser'
import { rs, inr2, INDIAN_STATES } from '@/lib/money'
import { tierFor } from '@/lib/customers'
import OldGoldForm from '@/components/OldGoldForm'
import type { Role } from '@/lib/staff'
import dynamic from 'next/dynamic'
import type { Payment } from './PayPanel'
const PayPanel = dynamic(() => import('./PayPanel'), { ssr: false })

type Line = { piece_id: string; tag: string; va_pct?: string; making_type?: string; making_value?: string }
type Customer = { phone: string; name: string; pan: string; gstin: string; address: string; state_code: string }
type Quote = { lines: any[]; totals: any; rates: Record<string, number> }
type Held = { id: string; at: string; lines: Line[]; customer: Customer; discount: string }
const EMPTY_C: Customer = { phone: '', name: '', pan: '', gstin: '', address: '', state_code: '' }
const MK: Record<string, string> = { per_g: '₹/g', fixed: '₹', pct: '%' }

type Shop = { name: string; upi: string | null; state: string; cashierLimit: number; pointsOn: boolean; pointValue: number; pointsMin: number; tiers: any[] }
type Voucher = { id: string; voucher_no: string; left: number }
type ReadyScheme = { id: string; scheme_no: string; plan_name: string; left: number }
export default function BillScreen({ role, shop, og }: { role: Role; shop: Shop; og: { purities: any[]; deduction: number } }) {
  const sb = useRef(supabaseBrowser()).current
  const scanRef = useRef<HTMLInputElement>(null)
  const [lines, setLines] = useState<Line[]>([])
  const [customer, setCustomer] = useState<Customer>(EMPTY_C)
  const [more, setMore] = useState(false)
  const [discount, setDiscount] = useState('')
  const [showDisc, setShowDisc] = useState(false)
  const [quote, setQuote] = useState<Quote | null>(null)
  const [qErr, setQErr] = useState('')
  const [scan, setScan] = useState('')
  const [hits, setHits] = useState<any[]>([])
  const [hit, setHit] = useState(0)
  const [scanMsg, setScanMsg] = useState('')
  const [sel, setSel] = useState(0)
  const [pay, setPay] = useState<Payment | null>(null)
  const [done, setDone] = useState<{ id: string; bill_no: string; total: number } | null>(null)
  const [held, setHeld] = useState<Held[]>([])
  const [showHeld, setShowHeld] = useState(false)
  const canPrice = role !== 'cashier'
  const [cust, setCust] = useState<any>(null)
  const [vouchers, setVouchers] = useState<Voucher[]>([])
  const [schemes, setSchemes] = useState<ReadyScheme[]>([])
  const [useV, setUseV] = useState<Record<string, boolean>>({})
  const [useS, setUseS] = useState<Record<string, boolean>>({})
  const [usePts, setUsePts] = useState('')
  const [ogOpen, setOgOpen] = useState(false)

  // Look the customer up once 10 digits are typed
  const loadCustomer = useCallback(async (phone: string, pick?: string) => {
    if (!/^[6-9][0-9]{9}$/.test(phone)) { setCust(null); setVouchers([]); setSchemes([]); setUseV({}); setUseS({}); setUsePts(''); return }
    const { data: c } = await sb.from('eb_customer_summary').select('id,name,address,pan,gstin,state_code,points,dues,spent_12m').eq('phone', phone).maybeSingle()
    setCust(c ?? null)
    if (!c) { setVouchers([]); setSchemes([]); return }
    setCustomer((cu) => cu.phone !== phone ? cu : { ...cu, name: cu.name || c.name || '', pan: cu.pan || c.pan || '', gstin: cu.gstin || c.gstin || '', address: cu.address || c.address || '', state_code: cu.state_code || c.state_code || '' })
    const [{ data: v }, { data: sc }] = await Promise.all([
      sb.from('eb_old_gold').select('id,voucher_no,value,used,paid_out').eq('customer_id', c.id).eq('status', 'open').order('created_at'),
      sb.from('eb_schemes').select('id,scheme_no,plan_name,bonus_given,used,eb_scheme_payments(amount)').eq('customer_id', c.id).eq('status', 'ready')])
    setVouchers((v ?? []).map((x) => ({ id: x.id, voucher_no: x.voucher_no, left: Number(x.value) - Number(x.used) - Number(x.paid_out) })))
    setSchemes((sc ?? []).map((x: any) => ({ id: x.id, scheme_no: x.scheme_no, plan_name: x.plan_name, left: x.eb_scheme_payments.reduce((a: number, p: any) => a + Number(p.amount), 0) + Number(x.bonus_given) - Number(x.used) })))
    if (pick) setUseV((u) => ({ ...u, [pick]: true }))
  }, [sb])
  useEffect(() => { loadCustomer(customer.phone) }, [customer.phone, loadCustomer])

  useEffect(() => { try { setHeld(JSON.parse(localStorage.getItem('eb_held') || '[]')) } catch { /* */ } scanRef.current?.focus() }, [])
  const saveHeld = (h: Held[]) => { setHeld(h); localStorage.setItem('eb_held', JSON.stringify(h)) }

  // Ask the server for the price every time the bill changes
  const reqId = useRef(0)
  useEffect(() => {
    if (!lines.length) { setQuote(null); setQErr(''); return }
    const id = ++reqId.current
    const t = setTimeout(async () => {
      const p = { lines: lines.map((l) => ({ piece_id: l.piece_id, ...(l.va_pct !== undefined && { va_pct: l.va_pct }), ...(l.making_type && { making_type: l.making_type }), ...(l.making_value !== undefined && { making_value: l.making_value }) })),
        discount: discount || 0, customer_state_code: customer.state_code || customer.gstin.slice(0, 2) || '' }
      const { data, error } = await sb.rpc('eb_quote', { p })
      if (id !== reqId.current) return
      if (error) { setQErr(error.message); setQuote(null) } else { setQErr(''); setQuote(data as Quote) }
    }, 120)
    return () => clearTimeout(t)
  }, [lines, discount, customer.state_code, customer.gstin, sb])

  // Find pieces as the cashier types or scans
  useEffect(() => {
    const q = scan.trim().toUpperCase()
    if (q.length < 2) { setHits([]); return }
    const t = setTimeout(async () => {
      const safe = q.replace(/[^A-Z0-9 ]/g, '')
      const { data: items } = await sb.from('eb_items').select('id,name').ilike('name', `%${safe}%`).limit(20)
      const ors = [`tag.ilike.${safe}%`, `huid.eq.${safe}`, `old_tag.ilike.${safe}%`]
      if (items?.length) ors.push(`item_id.in.(${items.map((i) => i.id).join(',')})`)
      const { data } = await sb.from('eb_pieces').select('id,tag,net_g,mrp,item_id,eb_items(name,pricing)').eq('status', 'in_stock').or(ors.join(',')).order('tag').limit(8)
      setHits(data ?? []); setHit(0)
    }, 150)
    return () => clearTimeout(t)
  }, [scan, sb])

  const addPiece = useCallback((p: { id: string; tag: string }) => {
    setScan(''); setHits([])
    setLines((ls) => {
      if (ls.some((l) => l.piece_id === p.id)) { setScanMsg(`${p.tag} is already on this bill.`); return ls }
      setScanMsg(''); setSel(ls.length); return [...ls, { piece_id: p.id, tag: p.tag }]
    })
  }, [])

  async function onScanEnter() {
    const q = scan.trim().toUpperCase()
    if (!q) return
    if (hits[hit]) return addPiece(hits[hit])
    const { data } = await sb.from('eb_pieces').select('id,tag,status').eq('tag', q).maybeSingle()
    if (!data) setScanMsg(`No piece with tag ${q}.`)
    else if (data.status !== 'in_stock') setScanMsg(`${q} is ${data.status === 'sold' ? 'already sold' : 'removed from stock'}.`)
    else addPiece(data)
  }

  function setLine(i: number, patch: Partial<Line>) { setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l))) }
  function removeLine(i: number) { setLines((ls) => ls.filter((_, j) => j !== i)); setSel((s) => Math.max(0, Math.min(s, lines.length - 2))) }
  function clearAll() { setUseV({}); setUseS({}); setUsePts(''); setLines([]); setCustomer(EMPTY_C); setDiscount(''); setShowDisc(false); setMore(false); setQuote(null); setScanMsg(''); scanRef.current?.focus() }
  function hold() {
    if (!lines.length) return
    saveHeld([{ id: String(Date.now()), at: new Date().toISOString(), lines, customer, discount }, ...held].slice(0, 20)); clearAll()
  }
  function resume(h: Held) { setLines(h.lines); setCustomer(h.customer); setDiscount(h.discount); setShowDisc(!!h.discount); saveHeld(held.filter((x) => x.id !== h.id)); setShowHeld(false) }
  function printEstimate() {
    if (!quote) return
    sessionStorage.setItem('eb_estimate', JSON.stringify({ quote, customer, at: new Date().toISOString() }))
    window.open('/print/estimate', '_blank')
  }

  const total = quote?.totals?.total ?? 0
  // Old gold, scheme and points go first; money covers the rest
  const credits: { method: string; label: string; amount: number; voucher_id?: string; scheme_id?: string; points?: number }[] = []
  let rest = total
  for (const v of vouchers) if (useV[v.id] && rest > 0) { const a = Math.min(v.left, rest); credits.push({ method: 'old_gold', label: `Old gold ${v.voucher_no}`, amount: a, voucher_id: v.id }); rest -= a }
  for (const sc of schemes) if (useS[sc.id] && rest > 0) { const a = Math.min(sc.left, rest); credits.push({ method: 'scheme', label: `Scheme ${sc.scheme_no}`, amount: a, scheme_id: sc.id }); rest -= a }
  const ptsWanted = Math.min(Number(usePts || 0), cust?.points ?? 0, Math.floor(rest / (shop.pointValue || 1)))
  const ptsBad = Number(usePts || 0) > 0 && Number(usePts) < shop.pointsMin
  if (ptsWanted > 0 && !ptsBad) { const a = Math.round(ptsWanted * shop.pointValue * 100) / 100; credits.push({ method: 'points', label: `${ptsWanted} points`, amount: a, points: ptsWanted }); rest -= a }
  const toCollect = Math.round(rest * 100) / 100
  const canDues = role !== 'cashier' && /^[6-9][0-9]{9}$/.test(customer.phone) && !!customer.name.trim()
  const tier = cust ? tierFor(Number(cust.spent_12m), shop.tiers) : null
  const needPan = total > 200000 && (!customer.name.trim() || !customer.pan.trim())
  const phoneBad = customer.phone !== '' && !/^[6-9][0-9]{9}$/.test(customer.phone)
  const blocked = !quote || !!qErr || needPan || phoneBad || ptsBad
  const startPay = (m: Payment) => { if (!blocked && toCollect > 0) setPay(m) }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (pay || done || ogOpen) return
      if (e.key === 'F2') { e.preventDefault(); scanRef.current?.focus() }
      if (e.key === 'F8') { e.preventDefault(); startPay('cash') }
      if (e.key === 'F9') { e.preventDefault(); startPay('upi') }
      if (e.key === 'F10') { e.preventDefault(); startPay('card') }
      if (e.key === 'F6') { e.preventDefault(); hold() }
      if (e.key === 'F5') { e.preventDefault(); printEstimate() }
    }
    window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey)
  })

  async function complete(payments: { method: string; amount: number; received?: number; ref?: string }[]) {
    const p = { lines: lines.map((l) => ({ piece_id: l.piece_id, ...(l.va_pct !== undefined && { va_pct: l.va_pct }), ...(l.making_type && { making_type: l.making_type }), ...(l.making_value !== undefined && { making_value: l.making_value }) })),
      discount: discount || 0, expected_total: total, customer, payments: [...credits.map(({ label, ...c }) => c), ...payments] }
    const { data, error } = await sb.rpc('eb_create_bill', { p })
    if (error) return error.message
    setPay(null); setDone(data as any); return null
  }

  if (done) return (
    <div className="card" style={{ maxWidth: 760, margin: '30px auto' }}>
      <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
        <div style={{ width: 48, height: 48, borderRadius: 24, background: '#e4f4ea', color: 'var(--green)', display: 'grid', placeItems: 'center', fontSize: 24 }}>✓</div>
        <div><h1 className="num">₹{rs(done.total)} received</h1><div className="sub" style={{ marginBottom: 0 }}>Bill <b>{done.bill_no}</b></div></div>
      </div>
      <div style={{ display: 'flex', gap: 10, marginTop: 22, justifyContent: 'flex-end' }}>
        <a className="btn" href={`/print/receipt/${done.id}`} target="_blank">Print receipt</a>
        <a className="btn" href={`/print/invoice/${done.id}`} target="_blank">A4 invoice</a>
        <button className="btn pri" autoFocus onClick={() => { setDone(null); clearAll() }}>New bill</button>
      </div>
    </div>
  )

  const T = quote?.totals
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 420px', gap: 24 }}>
      <section style={{ position: 'relative' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, background: '#fff', border: '2px solid var(--teal)', borderRadius: 14, padding: '10px 16px' }}>
          <span style={{ fontSize: 18, color: 'var(--muted)' }}>▥</span>
          <input ref={scanRef} aria-label="Scan or type tag" value={scan} onChange={(e) => setScan(e.target.value)} placeholder="Scan a tag, or type a piece name or tag number"
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); onScanEnter() } if (e.key === 'ArrowDown') { e.preventDefault(); setHit((h) => Math.min(h + 1, hits.length - 1)) } if (e.key === 'ArrowUp') { e.preventDefault(); setHit((h) => Math.max(h - 1, 0)) } if (e.key === 'Escape') setHits([]) }}
            style={{ border: 0, outline: 0, font: '16px Inter', flex: 1, background: 'transparent' }} />
          <kbd style={{ font: '600 11px Inter', border: '1px solid var(--line)', borderRadius: 6, padding: '3px 7px', color: 'var(--muted)' }}>F2</kbd>
        </div>
        {hits.length > 0 && <div className="card" role="listbox" style={{ position: 'absolute', left: 0, right: 0, top: 56, zIndex: 5, padding: 6 }}>
          {hits.map((h, i) => (
            <div key={h.id} role="option" aria-selected={i === hit} onMouseDown={() => addPiece(h)} style={{ padding: '9px 12px', borderRadius: 8, cursor: 'pointer', background: i === hit ? 'var(--goldbg)' : '', display: 'flex', gap: 12 }} className="num">
              <b>{h.tag}</b><span>{h.eb_items?.name}</span><span style={{ marginLeft: 'auto', color: 'var(--muted)' }}>{h.eb_items?.pricing === 'mrp' ? `MRP ₹${rs(h.mrp, 0)}` : `${Number(h.net_g).toFixed(3)} g`}</span>
            </div>))}
        </div>}
        {scanMsg && <div className="banner err" style={{ marginTop: 12, marginBottom: 0 }}>{scanMsg}</div>}
        {qErr && <div className="banner err" style={{ marginTop: 12, marginBottom: 0 }} role="alert">{qErr}</div>}

        {lines.map((l, i) => {
          const q = quote?.lines.find((x) => x.piece_id === l.piece_id)
          const isSel = i === sel
          return (
            <div key={l.piece_id} className="card" onClick={() => setSel(i)} style={{ marginTop: 14, ...(isSel ? { borderColor: 'var(--gold)', boxShadow: '0 0 0 3px #f5e3b3' } : {}) }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div style={{ width: 44, height: 44, borderRadius: 10, background: 'linear-gradient(135deg,#f6e2a8,#d4a017)', display: 'grid', placeItems: 'center', fontWeight: 700, color: '#5a3d00' }}>{(q?.item_name ?? l.tag).charAt(0)}</div>
                <div><b style={{ fontSize: 16 }}>{q?.item_name ?? l.tag}</b>
                  <div style={{ color: 'var(--muted)', fontSize: 12.5, marginTop: 2 }}>{q?.purity_code && <span className="tag" style={{ background: 'var(--goldbg)', color: '#8a6200' }}>{q.purity_code}</span>} &nbsp;Tag {l.tag}{q?.huid && ` · HUID ${q.huid}`}</div></div>
                <div style={{ marginLeft: 'auto', textAlign: 'right' }} className="num"><b style={{ fontSize: 18 }}>{q ? inr2(q.line_value) : '…'}</b><div style={{ fontSize: 12, color: 'var(--muted)' }}>before GST</div></div>
                <button aria-label={`Remove ${l.tag}`} onClick={(e) => { e.stopPropagation(); removeLine(i) }} style={{ border: 0, background: 'none', color: '#b9a', fontSize: 20, marginLeft: 10, cursor: 'pointer' }}>×</button>
              </div>
              {q && q.pricing === 'weight' && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6,1fr)', gap: 8, marginTop: 14 }} className="num">
                  <Box k="Net weight" v={`${Number(q.net_g).toFixed(3)} g`} />
                  <Box k={`Gold value @ ₹${rs(q.rate_per_g, 0)}`} v={inr2(q.metal_value)} />
                  {isSel && canPrice
                    ? <Edit k="VA %" val={l.va_pct ?? String(q.va_pct)} sub={`${Number(q.va_g).toFixed(3)} g · ${inr2(q.va_value)}`} on={(v) => setLine(i, { va_pct: v })} />
                    : <Box k={`VA ${Number(q.va_pct)}%`} v={`${Number(q.va_g).toFixed(3)} g · ${inr2(q.va_value)}`} changed={Number(q.va_pct) !== Number(q.item_va_pct)} />}
                  {isSel && canPrice
                    ? <Edit k={`Making ${MK[q.making_type]}`} val={l.making_value ?? String(q.making_input)} sub={inr2(q.making_value)} on={(v) => setLine(i, { making_value: v, making_type: q.making_type })} />
                    : <Box k={`Making ${q.making_input ? `${q.making_type === 'pct' ? '' : '₹'}${Number(q.making_input)}${q.making_type === 'per_g' ? '/g' : q.making_type === 'pct' ? '%' : ''}` : ''}`} v={Number(q.making_value) ? inr2(q.making_value) : '—'} changed={Number(q.making_input) !== Number(q.item_making_value)} />}
                  <Box k={`Stones${Number(q.stone_g) ? ` ${Number(q.stone_g).toFixed(3)} g` : ''}`} v={Number(q.stone_value) ? inr2(q.stone_value) : '—'} />
                  <Box k="Gross wt" v={`${Number(q.gross_g).toFixed(3)} g`} />
                </div>)}
              {q && q.pricing === 'mrp' && <div style={{ marginTop: 10, color: 'var(--muted)', fontSize: 13 }} className="num">Fixed price · MRP ₹{rs(q.mrp)} includes GST {Number(q.gst_pct)}%</div>}
            </div>)
        })}
        {!lines.length && <div style={{ textAlign: 'center', color: 'var(--muted)', padding: '70px 0' }}>Scan a tag to start the bill.</div>}
        <div style={{ marginTop: 16, color: 'var(--muted)', fontSize: 12.5, display: 'flex', gap: 18, flexWrap: 'wrap' }}>
          <span>Click a piece to {canPrice ? 'change its VA or making' : 'select it'}</span><span>F5 estimate</span><span>F6 hold</span><span>F8 cash · F9 UPI · F10 card</span>
        </div>
      </section>

      <aside className="card" style={{ alignSelf: 'start' }}>
        <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
          <button className="btn" style={{ padding: '6px 12px', fontSize: 13 }} onClick={() => setShowHeld(!showHeld)}>Held ({held.length})</button>
          <button className="btn" style={{ padding: '6px 12px', fontSize: 13 }} onClick={hold} disabled={!lines.length}>Hold</button>
          <button className="btn" style={{ padding: '6px 12px', fontSize: 13, marginLeft: 'auto' }} onClick={clearAll}>Clear</button>
        </div>
        {showHeld && <div style={{ border: '1px solid var(--line)', borderRadius: 12, padding: 8, marginBottom: 12 }}>
          {held.length === 0 && <div style={{ color: 'var(--muted)', fontSize: 13 }}>No held bills on this computer.</div>}
          {held.map((h) => <div key={h.id} style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13, padding: 4 }}>
            <span>{new Date(h.at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })} · {h.lines.length} pcs{h.customer.name && ` · ${h.customer.name}`}</span>
            <button className="btn" style={{ marginLeft: 'auto', padding: '4px 10px', fontSize: 12 }} onClick={() => resume(h)}>Open</button>
            <button className="btn" style={{ padding: '4px 10px', fontSize: 12 }} onClick={() => saveHeld(held.filter((x) => x.id !== h.id))}>×</button></div>)}
        </div>}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.2fr', gap: 8 }}>
          <input className="in" aria-label="Customer mobile" placeholder="Customer mobile" inputMode="numeric" maxLength={10} value={customer.phone} onChange={(e) => setCustomer({ ...customer, phone: e.target.value.replace(/\D/g, '') })} />
          <input className="in" aria-label="Customer name" placeholder="Name" value={customer.name} onChange={(e) => setCustomer({ ...customer, name: e.target.value })} />
        </div>
        {phoneBad && <div style={{ color: 'var(--maroon)', fontSize: 12, marginTop: 4 }}>Mobile must be 10 digits.</div>}
        {cust && <div data-testid="cust" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8, fontSize: 12.5 }} className="num">
          <span className="tag">Saved customer</span>{tier && <span className="tag gold">{tier}</span>}
          {shop.pointsOn && <span className="tag">{cust.points} points</span>}
          {Number(cust.dues) > 0 && <span className="tag red">Dues ₹{rs(cust.dues, 0)}</span>}</div>}
        {/^[6-9][0-9]{9}$/.test(customer.phone) && !cust && <div style={{ fontSize: 12.5, color: 'var(--muted)', marginTop: 6 }}>New customer: saved with this bill.</div>}
        <button onClick={() => setMore(!more)} style={{ border: 0, background: 'none', color: 'var(--teal)', font: '600 12.5px Inter', marginTop: 8, cursor: 'pointer', padding: 0 }}>{more ? '− Less' : '+ PAN, GSTIN, address'}</button>
        {(more || needPan) && <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 8 }}>
          <input className="in" aria-label="Customer PAN" placeholder="PAN" maxLength={10} value={customer.pan} onChange={(e) => setCustomer({ ...customer, pan: e.target.value.toUpperCase() })} />
          <input className="in" aria-label="Customer GSTIN" placeholder="GSTIN (business buyer)" maxLength={15} value={customer.gstin} onChange={(e) => setCustomer({ ...customer, gstin: e.target.value.toUpperCase() })} />
          <input className="in" aria-label="Customer address" placeholder="Address" style={{ gridColumn: '1/-1' }} value={customer.address} onChange={(e) => setCustomer({ ...customer, address: e.target.value })} />
          <select className="in" aria-label="Customer state" style={{ gridColumn: '1/-1' }} value={customer.state_code} onChange={(e) => setCustomer({ ...customer, state_code: e.target.value })}>
            <option value="">State: same as shop</option>{INDIAN_STATES.map(([c, n]) => <option key={c} value={c}>{c} · {n}</option>)}</select>
        </div>}
        {needPan && <div className="banner warn" style={{ marginTop: 10, marginBottom: 0, fontSize: 13 }}>Bills above ₹2,00,000 need the customer&apos;s name and PAN (Income Tax rule 114B).</div>}

        {(vouchers.length > 0 || schemes.length > 0 || (shop.pointsOn && cust?.points > 0)) && <div style={{ marginTop: 12, border: '1px solid var(--line)', borderRadius: 12, padding: 10, fontSize: 13 }} className="num">
          <b style={{ fontSize: 12.5, color: 'var(--muted)' }}>USE FOR THIS BILL</b>
          {vouchers.map((v) => <label key={v.id} style={{ display: 'flex', gap: 8, marginTop: 6 }}><input type="checkbox" checked={!!useV[v.id]} onChange={(e) => setUseV({ ...useV, [v.id]: e.target.checked })} /> Old gold {v.voucher_no}<span style={{ marginLeft: 'auto' }}>₹{rs(v.left, 0)}</span></label>)}
          {schemes.map((sc) => <label key={sc.id} style={{ display: 'flex', gap: 8, marginTop: 6 }}><input type="checkbox" checked={!!useS[sc.id]} onChange={(e) => setUseS({ ...useS, [sc.id]: e.target.checked })} /> Scheme {sc.scheme_no} · {sc.plan_name}<span style={{ marginLeft: 'auto' }}>₹{rs(sc.left, 0)}</span></label>)}
          {shop.pointsOn && cust?.points > 0 && <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 6 }}>Points (has {cust.points}, ₹{rs(shop.pointValue)} each)
            <input className="in" aria-label="Points to use" inputMode="numeric" value={usePts} onChange={(e) => setUsePts(e.target.value.replace(/\D/g, ''))} style={{ width: 90, marginLeft: 'auto', padding: '5px 8px' }} /></div>}
          {ptsBad && <div style={{ color: 'var(--maroon)', fontSize: 12, marginTop: 4 }}>At least {shop.pointsMin} points are needed to use them.</div>}
        </div>}
        <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 14, fontSize: 14 }} className="num"><tbody>
          {T ? <>
            <Row k={`${lines.length} piece${lines.length === 1 ? '' : 's'}${Number(T.net_g) ? ` · ${Number(T.net_g).toFixed(3)} g net` : ''}`} v="" />
            {Number(T.metal_value) > 0 && <Row k="Gold value" v={inr2(T.metal_value)} />}
            {Number(T.va_value) > 0 && <Row k="VA (wastage)" v={inr2(T.va_value)} />}
            {Number(T.making_value) > 0 && <Row k="Making" v={inr2(T.making_value)} />}
            {Number(T.stone_value) > 0 && <Row k="Stones" v={inr2(T.stone_value)} />}
            {Number(T.mrp_taxable) > 0 && <Row k="Fixed-price items (before GST)" v={inr2(T.mrp_taxable)} />}
            {Number(T.discount) > 0 && <Row k="Discount" v={'−' + inr2(T.discount)} />}
            <Row k={<b style={{ color: 'var(--ink)' }}>Taxable amount</b>} v={<b>{inr2(T.taxable)}</b>} sep />
            {T.inter_state ? <Row k="IGST" v={inr2(T.igst)} /> : <><Row k="CGST" v={inr2(T.cgst)} /><Row k="SGST" v={inr2(T.sgst)} /></>}
            <Row k="Round off" v={(Number(T.round_off) < 0 ? '−' : '+') + '₹' + rs(Math.abs(Number(T.round_off)))} />
            <Row k={<b style={{ color: 'var(--ink)' }}>Bill total</b>} v={<b>₹{rs(total, 0)}</b>} sep />
            {credits.map((c, i) => <Row key={i} k={'Less ' + c.label} v={'−₹' + rs(c.amount)} />)}
          </> : <Row k="Items" v="0" />}
        </tbody></table>
        <div style={{ marginTop: 12, background: 'var(--teal)', color: '#fff', borderRadius: 14, padding: '14px 18px', display: 'flex', alignItems: 'baseline' }} className="num">
          <span style={{ opacity: 0.85 }}>To collect</span><b style={{ marginLeft: 'auto', fontSize: 30 }} data-testid="total">₹{rs(credits.length ? toCollect : total, credits.length && toCollect % 1 ? 2 : 0)}</b>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 8, marginTop: 12 }}>
          {toCollect > 0 || !quote ? ([['upi', 'UPI', 'F9'], ['cash', 'Cash', 'F8'], ['card', 'Card', 'F10'], ['split', canDues ? 'Split / dues' : 'Split', '']] as [Payment, string, string][]).map(([m, l, k]) => (
            <button key={m} className="btn" disabled={blocked} onClick={() => startPay(m)} style={{ padding: '11px 0' }}>{l}<small style={{ display: 'block', fontWeight: 500, color: '#9aa', fontSize: 11 }}>{k || ' '}</small></button>))
            : <button className="btn pri" style={{ gridColumn: '1/-1' }} disabled={blocked} onClick={async () => { const e = await complete([]); if (e) setQErr(e) }}>Complete bill (nothing more to collect)</button>}
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 12, fontSize: 13 }}>
          <button onClick={() => setShowDisc(!showDisc)} disabled={!lines.length} style={{ border: 0, background: 'none', color: 'var(--teal)', font: '600 13px Inter', cursor: 'pointer', padding: 0 }}>+ Discount</button>
          <button onClick={() => setOgOpen(true)} disabled={!/^[6-9][0-9]{9}$/.test(customer.phone)} title="Enter the customer's mobile first" style={{ border: 0, background: 'none', color: 'var(--teal)', font: '600 13px Inter', cursor: 'pointer', padding: 0 }}>− Less old gold</button>
          <button onClick={printEstimate} disabled={!quote} style={{ border: 0, background: 'none', color: 'var(--teal)', font: '600 13px Inter', cursor: 'pointer', padding: 0 }}>Print estimate</button>
        </div>
        {showDisc && <div style={{ marginTop: 8 }}>
          <input className="in num" aria-label="Discount amount" placeholder="Discount ₹ (before GST)" inputMode="decimal" value={discount} onChange={(e) => setDiscount(e.target.value.replace(/[^0-9.]/g, ''))} />
          {role === 'cashier' && <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>Cashiers can give up to ₹{rs(shop.cashierLimit, 0)}.</div>}
        </div>}
      </aside>
      {pay && quote && <PayPanel mode={pay} total={toCollect} billTotal={total} credits={credits} allowDues={canDues} shop={shop} onClose={() => setPay(null)} onComplete={complete} />}
      {ogOpen && <div role="dialog" aria-label="Take old gold" style={{ position: 'fixed', inset: 0, background: 'var(--bg)', zIndex: 50, overflow: 'auto' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '14px 28px', borderBottom: '1px solid var(--line)', background: '#fff' }}>
          <button className="btn" onClick={() => setOgOpen(false)}>‹ Back to bill</button><b style={{ fontSize: 18 }}>Take old gold / silver</b></div>
        <div style={{ maxWidth: 1100, margin: '24px auto', padding: '0 20px' }}>
          <OldGoldForm purities={og.purities} defaultDeduction={og.deduction} phone={customer.phone} name={customer.name} canRaise={role !== 'cashier'}
            onCancel={() => setOgOpen(false)} onDone={async (v) => { setOgOpen(false); await loadCustomer(customer.phone, v.id) }} />
        </div></div>}
    </div>
  )
}

function Box({ k, v, changed }: { k: string; v: string; changed?: boolean }) {
  return <div style={{ background: changed ? '#fffaf0' : 'var(--bg)', borderRadius: 10, padding: '9px 11px', outline: changed ? '1.5px dashed var(--gold)' : '' }}>
    <span style={{ display: 'block', fontSize: 11.5, color: 'var(--muted)' }}>{k}{changed ? ' (changed)' : ''}</span><b style={{ fontSize: 14 }}>{v}</b></div>
}
function Edit({ k, val, sub, on }: { k: string; val: string; sub: string; on: (v: string) => void }) {
  return <div style={{ background: '#fffaf0', borderRadius: 10, padding: '6px 9px', outline: '1.5px dashed var(--gold)' }}>
    <label style={{ display: 'block', fontSize: 11.5, color: 'var(--muted)' }}>{k} ✎
      <input aria-label={k} value={val} inputMode="decimal" onClick={(e) => e.stopPropagation()} onChange={(e) => on(e.target.value.replace(/[^0-9.]/g, ''))}
        style={{ display: 'block', width: '100%', border: '1px solid var(--line)', borderRadius: 6, padding: '3px 6px', font: '700 14px Inter', marginTop: 2 }} /></label>
    <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>{sub}</span></div>
}
function Row({ k, v, sep }: { k: React.ReactNode; v: React.ReactNode; sep?: boolean }) {
  return <tr><td style={{ padding: '5px 0', color: 'var(--muted)', borderTop: sep ? '1px solid var(--line)' : '', paddingTop: sep ? 9 : 5 }}>{k}</td>
    <td style={{ textAlign: 'right', borderTop: sep ? '1px solid var(--line)' : '', paddingTop: sep ? 9 : 5 }}>{v}</td></tr>
}
