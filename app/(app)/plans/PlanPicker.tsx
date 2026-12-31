'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import type { Access } from '@/lib/access'

const PLANS = [
  { id: 'starter', name: 'Starter', month: 499, staff: 'Owner + 2 staff', branches: '1 branch' },
  { id: 'standard', name: 'Standard', month: 699, staff: 'Owner + 5 staff', branches: '1 branch' },
  { id: 'pro', name: 'Pro', month: 1499, staff: 'Unlimited staff', branches: '2 branches, more at ₹499 a month each' },
] as const
const rs = (n: number) => '₹' + n.toLocaleString('en-IN')
declare global { interface Window { Razorpay?: any } }

function loadCheckout(): Promise<boolean> {
  if (window.Razorpay) return Promise.resolve(true)
  return new Promise((ok) => { const s = document.createElement('script'); s.src = 'https://checkout.razorpay.com/v1/checkout.js'; s.onload = () => ok(true); s.onerror = () => ok(false); document.body.appendChild(s) })
}

export default function PlanPicker({ a }: { a: Access }) {
  const router = useRouter()
  const [period, setPeriod] = useState<'month' | 'year'>(a.period ?? 'month')
  const [extra, setExtra] = useState(a.plan === 'pro' ? a.extra_branches : 0)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const current = (p: string) => a.plan === p && !a.read_only

  async function checkout(kind: 'once' | 'autopay', plan: string) {
    setBusy(true); setMsg(null)
    const x = plan === 'pro' ? extra : 0
    const r = await fetch(kind === 'once' ? '/api/billing/order' : '/api/billing/autopay', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ plan, period, extra: x }) })
    const j = await r.json()
    if (!r.ok) { setBusy(false); setMsg({ ok: false, text: j.error }); return }
    if (j.done) { setBusy(false); setMsg({ ok: true, text: `Plan changed. Receipt ${j.receipt_no}.` }); router.refresh(); return }
    if (!(await loadCheckout())) { setBusy(false); setMsg({ ok: false, text: 'Could not open Razorpay. Check the internet connection and try again.' }); return }
    const rp = new window.Razorpay({
      key: j.key, name: 'Ease Bill', description: j.description, ...(j.order_id ? { order_id: j.order_id } : { subscription_id: j.subscription_id }),
      prefill: { contact: j.contact }, theme: { color: '#0f5e63' },
      handler: async (resp: any) => {
        const v = await fetch('/api/billing/verify', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(resp) })
        const vj = await v.json(); setBusy(false)
        if (!v.ok) { setMsg({ ok: false, text: vj.error }); return }
        setMsg({ ok: true, text: vj.autopay ? (vj.receipt_no ? `Auto-pay is on and the first payment is done. Receipt ${vj.receipt_no}.` : `Auto-pay is on. The first charge is on ${new Date(j.first_charge).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}.`)
          : `Payment received. Receipt ${vj.receipt_no}.${vj.autopay_stopped ? ' Your old auto-pay was for a different plan and has been turned off; set it up again for this plan.' : ''}` })
        router.refresh()
      },
      modal: { ondismiss: () => setBusy(false) },
    })
    rp.on?.('payment.failed', (e: any) => { setBusy(false); setMsg({ ok: false, text: e?.error?.description || 'The payment did not go through.' }) })
    rp.open()
  }
  async function stopAutopay() {
    if (!window.confirm('Turn off auto-pay? Your plan stays on until it ends; after that you pay with Pay now.')) return
    setBusy(true); const r = await fetch('/api/billing/autopay', { method: 'DELETE' }); const j = await r.json(); setBusy(false)
    setMsg(r.ok ? { ok: true, text: 'Auto-pay is off.' } : { ok: false, text: j.error }); router.refresh()
  }

  return <>
    {msg && <div className={`banner ${msg.ok ? 'ok' : 'err'}`} role="status">{msg.text}</div>}
    <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 12 }}>
      <div role="group" aria-label="Billing period" style={{ display: 'flex', gap: 4, background: 'var(--bg)', padding: 4, borderRadius: 10 }}>
        {(['month', 'year'] as const).map((p) => <button key={p} type="button" className={`btn ${period === p ? 'pri' : ''}`} style={{ padding: '6px 14px' }} onClick={() => setPeriod(p)}>{p === 'month' ? 'Monthly' : 'Yearly · 2 months free'}</button>)}
      </div>
      {a.autopay && <span className="tag" style={{ marginLeft: 'auto' }}>Auto-pay on</span>}
      {a.autopay && <button type="button" className="btn" disabled={busy} onClick={stopAutopay}>Turn off auto-pay</button>}
    </div>
    <div className="grid3" style={{ alignItems: 'stretch' }}>
      {PLANS.map((p) => {
        const x = p.id === 'pro' ? extra : 0
        const price = (p.month + x * 499) * (period === 'year' ? 10 : 1)
        return <div key={p.id} className="card" style={p.id === 'pro' ? { borderColor: 'var(--gold)', borderWidth: 2 } : {}}>
          <b style={{ fontSize: 17 }}>{p.name}</b>{current(p.id) && <span className="tag" style={{ marginLeft: 8 }}>Your plan</span>}
          <div className="num" style={{ fontSize: 28, fontWeight: 700, margin: '8px 0 2px' }}>{rs(price)}<span style={{ fontSize: 14, fontWeight: 400, color: 'var(--muted)' }}> / {period === 'year' ? 'year' : 'month'}</span></div>
          {period === 'year' && <div style={{ fontSize: 12.5, color: 'var(--green)' }}>{rs(price / 10)} a month, 2 months free</div>}
          <ul style={{ paddingLeft: 18, lineHeight: 1.8, fontSize: 14, marginTop: 8 }}><li>Every feature</li><li>{p.staff}</li><li>{p.branches}</li></ul>
          {p.id === 'pro' && <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13.5, margin: '4px 0 8px' }}>Extra branches
            <input aria-label="Extra branches" type="number" min={0} max={20} className="in num" style={{ width: 72 }} value={extra} onChange={(e) => setExtra(Math.max(0, Math.min(20, Number(e.target.value) || 0)))} /></label>}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
            <button type="button" className="btn pri" disabled={busy} onClick={() => checkout('once', p.id)}>{current(p.id) ? 'Renew now' : 'Pay now'}</button>
            {!a.autopay && <button type="button" className="btn" disabled={busy} onClick={() => checkout('autopay', p.id)}>Set up auto-pay</button>}
          </div>
        </div>
      })}
    </div>
    <p style={{ fontSize: 12.5, color: 'var(--muted)', marginTop: 10 }}>Pay by UPI, card or net banking through Razorpay; Ease Bill never sees your card or UPI PIN. Auto-pay charges the same plan each {period === 'year' ? 'year' : 'month'} by UPI AutoPay or card, and you can turn it off any time. Moving to a higher plan starts now and the unused days of your current plan are taken off the price. A lower plan starts when the current one ends. Bazaarly is not yet registered for GST, so no GST is added.</p>
  </>
}
