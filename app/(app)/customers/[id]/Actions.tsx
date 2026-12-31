'use client'
import { useState } from 'react'
import { useRpc } from '@/lib/useRpc'
import { rs } from '@/lib/money'

export function CollectDues({ id, due }: { id: string; due: number }) {
  const { run, busy, err, ok } = useRpc()
  const [amt, setAmt] = useState(String(due))
  const [method, setMethod] = useState('cash')
  const [ref, setRef] = useState('')
  return (
    <div style={{ background: 'var(--bg)', borderRadius: 12, padding: 12, marginTop: 10 }}>
      {err && <div className="banner err" style={{ marginBottom: 8 }}>{err}</div>}{ok && <div className="banner ok" style={{ marginBottom: 8 }}>{ok}</div>}
      <div style={{ display: 'flex', gap: 8, alignItems: 'end' }}>
        <div style={{ flex: 1 }}><label className="f" htmlFor="d-amt" style={{ marginTop: 0 }}>Collect (owes ₹{rs(due)})</label><input id="d-amt" className="in num" inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value.replace(/[^0-9.]/g, ''))} /></div>
        <select className="in" aria-label="Paid by" value={method} onChange={(e) => setMethod(e.target.value)} style={{ width: 100 }}><option value="cash">Cash</option><option value="upi">UPI</option><option value="card">Card</option></select>
        <input className="in" aria-label="Reference" placeholder="Ref (optional)" value={ref} onChange={(e) => setRef(e.target.value)} style={{ width: 140 }} />
        <button className="btn pri" disabled={busy} onClick={() => run('eb_collect_dues', { p_customer: id, p_amount: Number(amt), p_method: method, p_ref: ref }, 'Payment saved.')}>Save payment</button>
      </div>
    </div>
  )
}

export function AdjustPoints({ id }: { id: string }) {
  const { run, busy, err, ok } = useRpc()
  const [n, setN] = useState('')
  const [why, setWhy] = useState('')
  return (
    <div style={{ background: 'var(--bg)', borderRadius: 12, padding: 12, marginTop: 10 }}>
      {err && <div className="banner err" style={{ marginBottom: 8 }}>{err}</div>}{ok && <div className="banner ok" style={{ marginBottom: 8 }}>{ok}</div>}
      <div style={{ display: 'flex', gap: 8 }}>
        <input className="in num" aria-label="Points to add or take away" placeholder="+50 or −50" value={n} onChange={(e) => setN(e.target.value.replace(/[^0-9-]/g, ''))} style={{ width: 130 }} />
        <input className="in" aria-label="Reason for points" placeholder="Reason" value={why} onChange={(e) => setWhy(e.target.value)} />
        <button className="btn" disabled={busy} onClick={async () => { if (await run('eb_adjust_points', { p_customer: id, p_change: Number(n), p_reason: why }, 'Points changed.')) { setN(''); setWhy('') } }}>Adjust</button>
      </div>
    </div>
  )
}
