'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useRpc } from '@/lib/useRpc'
import { rs } from '@/lib/money'

export function PayInstalment({ id, monthly, left }: { id: string; monthly: number; left: number }) {
  const router = useRouter()
  const { run, busy, err } = useRpc()
  const [n, setN] = useState('1')
  const [method, setMethod] = useState('cash')
  const [ref, setRef] = useState('')
  async function pay() { const pid = await run<number>('eb_pay_scheme', { p_id: id, p_instalments: Number(n), p_method: method, p_ref: ref }, '', false); if (pid) { router.replace(`/schemes/${id}?new=${pid}`); router.refresh() } }
  return (
    <div className="card"><b>Take instalment</b>
      {err && <div className="banner err" style={{ marginTop: 8 }}>{err}</div>}
      <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
        <select className="in" aria-label="Instalments" value={n} onChange={(e) => setN(e.target.value)} style={{ width: 150 }}>
          {Array.from({ length: left }, (_, i) => i + 1).map((k) => <option key={k} value={k}>{k} month{k > 1 ? 's' : ''} · ₹{rs(k * monthly, 0)}</option>)}</select>
        <select className="in" aria-label="Instalment paid by" value={method} onChange={(e) => setMethod(e.target.value)} style={{ width: 100 }}><option value="cash">Cash</option><option value="upi">UPI</option><option value="card">Card</option></select>
        <input className="in" aria-label="Instalment reference" placeholder="Ref" value={ref} onChange={(e) => setRef(e.target.value)} />
      </div>
      <button className="btn pri" style={{ marginTop: 10 }} disabled={busy} onClick={pay}>Save ₹{rs(Number(n) * monthly, 0)}</button>
    </div>
  )
}

export function CloseEarly({ id, paid }: { id: string; paid: number }) {
  const { run, busy, err } = useRpc()
  const [open, setOpen] = useState(false)
  const [why, setWhy] = useState('')
  if (!open) return <button className="btn" style={{ marginTop: 14 }} onClick={() => setOpen(true)}>Close early…</button>
  return (
    <div className="card" style={{ marginTop: 14, borderColor: '#e7b9c5' }}><b>Close early</b>
      <p className="sub" style={{ margin: '4px 0 0' }}>The customer can use the ₹{rs(paid, 0)} paid so far on a bill, with no bonus. Saved in the activity log.</p>
      {err && <div className="banner err" style={{ marginTop: 8 }}>{err}</div>}
      <input className="in" aria-label="Close reason" placeholder="Reason" value={why} onChange={(e) => setWhy(e.target.value)} style={{ marginTop: 10 }} />
      <div style={{ display: 'flex', gap: 8, marginTop: 10 }}><button className="btn" onClick={() => setOpen(false)}>Keep running</button>
        <button className="btn" style={{ color: 'var(--maroon)' }} disabled={busy || why.trim().length < 3} onClick={() => run('eb_close_scheme_early', { p_id: id, p_reason: why })}>Close early</button></div>
    </div>
  )
}
