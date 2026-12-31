'use client'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { supabaseBrowser } from '@/lib/supabase-browser'
import { useRpc } from '@/lib/useRpc'
import { rs } from '@/lib/money'
import { bonusText } from '@/lib/schemes'

export default function JoinForm({ plans, phone: ph }: { plans: any[]; phone: string }) {
  const router = useRouter()
  const { run, busy, err } = useRpc()
  const [phone, setPhone] = useState(ph)
  const [name, setName] = useState('')
  const [plan, setPlan] = useState(plans[0]?.id ?? '')
  const [method, setMethod] = useState('cash')
  const [ref, setRef] = useState('')
  useEffect(() => { if (phone.length === 10) supabaseBrowser().from('eb_customers').select('name').eq('phone', phone).maybeSingle().then(({ data }) => data?.name && setName((n) => n || data.name)) }, [phone])
  const p = plans.find((x) => x.id === plan)
  async function join(e: React.FormEvent) {
    e.preventDefault()
    const r = await run<any>('eb_join_scheme', { p: { phone, name, plan_id: plan, method, ref } }, '', false)
    if (r) router.push(`/schemes/${r.id}?new=${r.payment_id}`)
  }
  return (
    <form className="card" onSubmit={join}>
      {err && <div className="banner err">{err}</div>}
      <div className="grid2">
        <div><label className="f" htmlFor="j-ph">Customer mobile</label><input id="j-ph" className="in num" inputMode="numeric" maxLength={10} value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))} /></div>
        <div><label className="f" htmlFor="j-nm">Name</label><input id="j-nm" className="in" value={name} onChange={(e) => setName(e.target.value)} /></div>
      </div>
      <label className="f" htmlFor="j-pl">Plan</label>
      <select id="j-pl" className="in" value={plan} onChange={(e) => setPlan(e.target.value)}>{plans.map((x) => <option key={x.id} value={x.id}>{x.name} · ₹{rs(x.monthly_amount, 0)} × {x.months}</option>)}</select>
      {p && <p style={{ color: 'var(--muted)', fontSize: 13, marginTop: 6 }}>{bonusText(p.bonus_type, p.bonus_value, p.monthly_amount)}</p>}
      <div className="grid2">
        <div><label className="f" htmlFor="j-m">First instalment ₹{p ? rs(p.monthly_amount, 0) : ''} paid by</label><select id="j-m" className="in" value={method} onChange={(e) => setMethod(e.target.value)}><option value="cash">Cash</option><option value="upi">UPI</option><option value="card">Card</option></select></div>
        <div><label className="f" htmlFor="j-r">Reference (optional)</label><input id="j-r" className="in" value={ref} onChange={(e) => setRef(e.target.value)} /></div>
      </div>
      <button className="btn pri" disabled={busy || phone.length !== 10 || !name.trim()} style={{ marginTop: 16 }}>Join</button>
    </form>
  )
}
