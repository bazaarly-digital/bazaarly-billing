'use client'
import { useState } from 'react'
import { useRpc } from '@/lib/useRpc'
import { rs } from '@/lib/money'
import { bonusText } from '@/lib/schemes'

const EMPTY = { id: '', name: '', monthly_amount: '', months: '11', bonus_type: 'instalments', bonus_value: '1', active: true }
export default function PlansEditor({ plans }: { plans: any[] }) {
  const { run, busy, err, ok } = useRpc()
  const [f, setF] = useState<any>(EMPTY)
  const total = Number(f.monthly_amount || 0) * Number(f.months || 0)
  const bonus = f.bonus_type === 'instalments' ? Number(f.bonus_value || 0) * Number(f.monthly_amount || 0) : f.bonus_type === 'fixed' ? Number(f.bonus_value || 0) : 0
  async function save(e: React.FormEvent) { e.preventDefault(); if (await run('eb_save_plan', { p: f }, f.id ? 'Plan saved.' : 'Plan added.')) setF(EMPTY) }
  return (
    <>
      <div className="card"><table className="t num">
        <thead><tr><th>Plan</th><th>Monthly</th><th>Months</th><th>Bonus</th><th>Customer can buy for</th><th></th></tr></thead>
        <tbody>{plans.map((p) => <tr key={p.id} style={p.active ? {} : { color: 'var(--muted)' }}>
          <td><b>{p.name}</b>{!p.active && ' (not offered)'}</td><td>₹{rs(p.monthly_amount, 0)}</td><td>{p.months}</td><td>{bonusText(p.bonus_type, p.bonus_value, p.monthly_amount)}</td>
          <td>₹{rs(Number(p.monthly_amount) * p.months + (p.bonus_type === 'instalments' ? Number(p.bonus_value) * Number(p.monthly_amount) : p.bonus_type === 'fixed' ? Number(p.bonus_value) : 0), 0)}</td>
          <td><button className="btn" style={{ padding: '4px 10px', fontSize: 12 }} onClick={() => setF({ ...p, monthly_amount: String(p.monthly_amount), months: String(p.months), bonus_value: String(Number(p.bonus_value)) })}>Edit</button></td></tr>)}
          {!plans.length && <tr><td colSpan={6} style={{ color: 'var(--muted)' }}>No plans yet. Add the shop&apos;s plans below.</td></tr>}</tbody></table></div>
      <form className="card" style={{ marginTop: 14 }} onSubmit={save}>
        <b>{f.id ? `Edit ${f.name}` : 'Add a plan'}</b>
        {err && <div className="banner err" style={{ marginTop: 8 }}>{err}</div>}{ok && <div className="banner ok" style={{ marginTop: 8 }}>{ok}</div>}
        <div className="grid3">
          <div><label className="f" htmlFor="pl-n">Plan name</label><input id="pl-n" className="in" placeholder="11 + 1 Plan ₹1,000" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
          <div><label className="f" htmlFor="pl-a">Monthly amount ₹</label><input id="pl-a" className="in num" inputMode="decimal" value={f.monthly_amount} onChange={(e) => setF({ ...f, monthly_amount: e.target.value.replace(/[^0-9.]/g, '') })} /></div>
          <div><label className="f" htmlFor="pl-m">Months the customer pays</label><input id="pl-m" className="in num" inputMode="numeric" value={f.months} onChange={(e) => setF({ ...f, months: e.target.value.replace(/\D/g, '') })} /></div>
        </div>
        <div className="grid3">
          <div><label className="f" htmlFor="pl-bt">Shop&apos;s bonus</label><select id="pl-bt" className="in" value={f.bonus_type} onChange={(e) => setF({ ...f, bonus_type: e.target.value })}>
            <option value="instalments">Extra instalments</option><option value="fixed">Fixed ₹</option><option value="none">No bonus</option></select></div>
          {f.bonus_type !== 'none' && <div><label className="f" htmlFor="pl-bv">{f.bonus_type === 'instalments' ? 'How many instalments' : 'Bonus ₹'}</label><input id="pl-bv" className="in num" inputMode="decimal" value={f.bonus_value} onChange={(e) => setF({ ...f, bonus_value: e.target.value.replace(/[^0-9.]/g, '') })} /></div>}
          {f.id && <div><label className="f">&nbsp;</label><label style={{ display: 'flex', gap: 8, alignItems: 'center', paddingTop: 10 }}><input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> Offer to new customers</label></div>}
        </div>
        {total > 0 && <p className="num" style={{ marginTop: 12, background: 'var(--goldbg)', borderRadius: 10, padding: '10px 14px' }}>Customer pays ₹{rs(f.monthly_amount, 0)} × {f.months} = ₹{rs(total, 0)}; shop adds ₹{rs(bonus, 0)}; customer can buy for <b>₹{rs(total + bonus, 0)}</b>.</p>}
        <div style={{ display: 'flex', gap: 8, marginTop: 12 }}><button className="btn pri" disabled={busy}>{f.id ? 'Save plan' : 'Add plan'}</button>{f.id && <button type="button" className="btn" onClick={() => setF(EMPTY)}>Cancel</button>}</div>
      </form>
    </>
  )
}
