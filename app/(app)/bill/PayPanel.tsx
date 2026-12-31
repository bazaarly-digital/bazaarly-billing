'use client'
import { useEffect, useMemo, useState } from 'react'
import bwip from 'bwip-js/browser'
import { rs } from '@/lib/money'

export type Payment = 'upi' | 'cash' | 'card' | 'split'
type Pay = { method: string; amount: number; received?: number; ref?: string }

export default function PayPanel({ mode, total, billTotal, credits, allowDues, shop, onClose, onComplete }: {
  mode: Payment; total: number; billTotal: number; credits: { label: string; amount: number }[]; allowDues: boolean; shop: { name: string; upi: string | null }
  onClose: () => void; onComplete: (p: Pay[]) => Promise<string | null>
}) {
  const [ref, setRef] = useState('')
  const [received, setReceived] = useState(String(total))
  const [split, setSplit] = useState({ cash: '', upi: '', card: '', dues: '' })
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k) }, [onClose])

  const qr = useMemo(() => {
    if (!shop.upi || (mode !== 'upi' && mode !== 'split')) return ''
    const amt = mode === 'split' ? Number(split.upi || 0) : total
    if (!(amt > 0)) return ''
    const url = `upi://pay?pa=${encodeURIComponent(shop.upi)}&pn=${encodeURIComponent(shop.name)}&am=${amt.toFixed(2)}&cu=INR&tn=${encodeURIComponent('Jewellery bill')}`
    try { return bwip.toSVG({ bcid: 'qrcode', text: url, scale: 4 }) } catch { return '' }
  }, [mode, shop, total, split.upi])

  const methods: ('cash' | 'upi' | 'card' | 'dues')[] = allowDues ? ['cash', 'upi', 'card', 'dues'] : ['cash', 'upi', 'card']
  const recv = Number(received || 0)
  const splitSum = Number(split.cash || 0) + Number(split.upi || 0) + Number(split.card || 0) + (allowDues ? Number(split.dues || 0) : 0)
  const left = Math.round((total - splitSum) * 100) / 100
  const cashOver = (mode === 'cash' ? total : Number(split.cash || 0)) >= 200000

  async function go() {
    setErr('')
    let pays: Pay[] = []
    if (mode === 'cash') { if (recv < total) { setErr('Received is less than the bill.'); return } pays = [{ method: 'cash', amount: total, received: recv }] }
    if (mode === 'upi') pays = [{ method: 'upi', amount: total, ref }]
    if (mode === 'card') pays = [{ method: 'card', amount: total, ref }]
    if (mode === 'split') {
      if (left !== 0) { setErr(left > 0 ? `₹${rs(left)} still to collect.` : `That is ₹${rs(-left)} more than the bill.`); return }
      pays = methods.filter((m) => Number(split[m]) > 0).map((m) => ({ method: m, amount: Number(split[m]), ...(m !== 'cash' && m !== 'dues' && ref ? { ref } : {}) }))
    }
    setBusy(true)
    const e = await onComplete(pays)
    setBusy(false)
    if (e) setErr(e)
  }

  const title = { upi: 'UPI', cash: 'Cash', card: 'Card', split: 'Split payment' }[mode]
  return (
    <div role="dialog" aria-label={`${title} payment`} style={{ position: 'fixed', inset: 0, background: 'var(--bg)', zIndex: 50, overflow: 'auto' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '14px 28px', borderBottom: '1px solid var(--line)', background: '#fff' }}>
        <button className="btn" onClick={onClose}>‹ Back</button><b style={{ fontSize: 18 }} className="num">{title} · ₹{rs(total)}</b>
        <span style={{ marginLeft: 'auto', fontSize: 12, color: 'var(--muted)' }}>Esc to go back</span>
      </div>
      <div style={{ maxWidth: 760, margin: '28px auto', padding: '0 20px' }}>
        {err && <div className="banner err" role="alert">{err}</div>}
        {credits.length > 0 && <div className="card num" style={{ marginBottom: 14, fontSize: 13.5 }}>Bill ₹{rs(billTotal)}{credits.map((c, i) => <span key={i}> − {c.label} ₹{rs(c.amount)}</span>)} = <b>₹{rs(total)} to collect</b></div>}
        {cashOver && <div className="banner warn">Cash of ₹2,00,000 or more on one bill is not allowed by law (Income Tax s.269ST). Take the rest by UPI or card.</div>}
        {mode === 'upi' && <div className="card" style={{ display: 'flex', gap: 22, alignItems: 'center' }}>
          {qr ? <div style={{ width: 220, height: 220, background: '#fff', padding: 8 }} dangerouslySetInnerHTML={{ __html: qr.replace('<svg ', '<svg width="204" height="204" ') }} />
            : <div style={{ width: 220, height: 220, background: 'var(--bg)', display: 'grid', placeItems: 'center', textAlign: 'center', color: 'var(--muted)', fontSize: 13, padding: 16 }}>Add the shop&apos;s UPI ID in Settings to show a QR with the amount.</div>}
          <div className="num"><div style={{ color: 'var(--muted)' }}>Customer scans with any UPI app</div>
            <div style={{ fontSize: 32, fontWeight: 700, margin: '6px 0' }}>₹{rs(total)}</div>
            {shop.upi && <div style={{ color: 'var(--muted)' }}>Pays to {shop.upi}</div>}
            <div style={{ fontSize: 13, color: 'var(--muted)', marginTop: 12 }}>Check the money has arrived (phone or soundbox) before you tap Payment received.</div></div>
        </div>}
        {mode === 'cash' && <div className="card num">
          <label className="f" htmlFor="recv">Received from customer</label>
          <input id="recv" className="in" autoFocus inputMode="decimal" value={received} onChange={(e) => setReceived(e.target.value.replace(/[^0-9.]/g, ''))} onFocus={(e) => e.target.select()} onKeyDown={(e) => e.key === 'Enter' && go()} style={{ fontSize: 22 }} />
          <div style={{ fontSize: 26, fontWeight: 700, marginTop: 12, color: recv >= total ? 'var(--green)' : 'var(--maroon)' }}>{recv >= total ? `Change: ₹${rs(recv - total)}` : `Short by ₹${rs(total - recv)}`}</div>
        </div>}
        {mode === 'split' && <div className="card num">
          {methods.map((m) => <div key={m}><label className="f" htmlFor={`sp-${m}`}>{m === 'dues' ? 'DUES (customer pays later)' : m.toUpperCase()}</label>
            <input id={`sp-${m}`} className="in" inputMode="decimal" placeholder="0" value={split[m]} onChange={(e) => setSplit({ ...split, [m]: e.target.value.replace(/[^0-9.]/g, '') })} /></div>)}
          <div style={{ marginTop: 10, color: left === 0 ? 'var(--green)' : 'var(--muted)' }}>{left === 0 ? 'Fully collected' : left > 0 ? `Left to collect: ₹${rs(left)}` : `Over by ₹${rs(-left)}`}</div>
          {qr && <div style={{ marginTop: 12, display: 'flex', gap: 14, alignItems: 'center' }}><div style={{ width: 150, height: 150 }} dangerouslySetInnerHTML={{ __html: qr.replace('<svg ', '<svg width="150" height="150" ') }} /><span style={{ color: 'var(--muted)', fontSize: 13 }}>QR for the UPI part (₹{rs(split.upi || 0)})</span></div>}
        </div>}
        {mode !== 'cash' && <div className="card" style={{ marginTop: 14 }}>
          <label className="f" htmlFor="ref">{mode === 'card' ? 'Card slip / approval number (optional)' : 'UPI transaction ID (optional)'}</label>
          <input id="ref" className="in" value={ref} onChange={(e) => setRef(e.target.value)} maxLength={40} />
        </div>}
        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 18 }}>
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn pri" disabled={busy || cashOver} onClick={go}>{busy ? 'Saving…' : mode === 'upi' ? 'Payment received' : 'Complete bill'}</button>
        </div>
      </div>
    </div>
  )
}
