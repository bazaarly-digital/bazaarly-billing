'use client'
import { useState } from 'react'
import { useRpc } from '@/lib/useRpc'
import { rs } from '@/lib/money'

export function PayOut({ id, left }: { id: string; left: number }) {
  const { run, busy, err } = useRpc()
  const [amt, setAmt] = useState(String(left))
  const [method, setMethod] = useState('upi')
  const [ref, setRef] = useState('')
  const cashBig = method === 'cash' && Number(amt) > 10000
  return (
    <div className="card"><b>Pay out instead of using on a bill</b>
      {err && <div className="banner err" style={{ marginTop: 8 }}>{err}</div>}
      <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
        <input className="in num" aria-label="Pay out amount" inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value.replace(/[^0-9.]/g, ''))} />
        <select className="in" aria-label="Pay out by" value={method} onChange={(e) => setMethod(e.target.value)} style={{ width: 110 }}><option value="upi">UPI</option><option value="bank">Bank</option><option value="cash">Cash</option></select>
        <input className="in" aria-label="Pay out reference" placeholder="Ref" value={ref} onChange={(e) => setRef(e.target.value)} style={{ width: 120 }} />
      </div>
      {cashBig && <div className="banner warn" style={{ marginTop: 10, marginBottom: 0, fontSize: 13 }}>Cash over ₹10,000 a day to one person is not allowed as a business expense (Income Tax s.40A(3)). Prefer UPI or bank.</div>}
      <button className="btn pri" style={{ marginTop: 10 }} disabled={busy} onClick={() => run('eb_old_gold_payout', { p_id: id, p_amount: Number(amt), p_method: method, p_ref: ref })}>Pay out ₹{rs(amt || 0)}</button>
    </div>
  )
}

export function CancelVoucher({ id }: { id: string }) {
  const { run, busy, err } = useRpc()
  const [why, setWhy] = useState('')
  return (
    <div className="card" style={{ borderColor: '#e7b9c5' }}><b>Cancel voucher</b>
      <p className="sub" style={{ margin: '4px 0 0' }}>Only if the customer took the old gold back. Saved in the activity log.</p>
      {err && <div className="banner err" style={{ marginTop: 8 }}>{err}</div>}
      <input className="in" aria-label="Cancel reason" placeholder="Reason" value={why} onChange={(e) => setWhy(e.target.value)} style={{ marginTop: 10 }} />
      <button className="btn" style={{ marginTop: 10, color: 'var(--maroon)' }} disabled={busy || why.trim().length < 3} onClick={() => run('eb_cancel_old_gold', { p_id: id, p_reason: why })}>Cancel voucher</button>
    </div>
  )
}
