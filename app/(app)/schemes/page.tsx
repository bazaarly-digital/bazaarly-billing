import Link from 'next/link'
import { requireStaff } from '@/lib/staff'
import { supabaseServer } from '@/lib/supabase-server'
import { todayIST } from '@/lib/rates'
import { rs } from '@/lib/money'
import { schemeFigures, fmtDate, type SchemeRow } from '@/lib/schemes'

export const dynamic = 'force-dynamic'
const TABS = [['running', 'Running'], ['overdue', 'Overdue'], ['ready', 'Ready to use'], ['all', 'All']] as const

export default async function Schemes({ searchParams }: { searchParams: { t?: string; q?: string } }) {
  const staff = await requireStaff()
  const t = TABS.some(([k]) => k === searchParams.t) ? searchParams.t! : 'running'
  const q = (searchParams.q ?? '').trim().replace(/[^A-Za-z0-9\- ]/g, '')
  const sb = supabaseServer()
  let query = sb.from('eb_schemes').select('id,scheme_no,plan_name,joined_on,months,monthly_amount,bonus_given,used,status,eb_customers!inner(id,name,phone),eb_scheme_payments(amount,instalments)').order('scheme_no', { ascending: false }).limit(500)
  if (t === 'running' || t === 'overdue') query = query.eq('status', 'running')
  if (t === 'ready') query = query.eq('status', 'ready')
  if (q) query = /^\d+$/.test(q) ? query.ilike('eb_customers.phone', `%${q}%`) : /^GS/i.test(q) ? query.ilike('scheme_no', `%${q}%`) : query.ilike('eb_customers.name', `%${q}%`)
  const { data } = await query
  const today = todayIST()
  let rows = (data ?? []).map((s: any) => ({ s, f: schemeFigures(s as SchemeRow) }))
  if (t === 'overdue') rows = rows.filter((r) => r.f.nextDue && r.f.nextDue < today).sort((a, b) => a.f.nextDue!.localeCompare(b.f.nextDue!))
  const { data: all } = await sb.from('eb_schemes').select('id,scheme_no,plan_name,joined_on,months,monthly_amount,bonus_given,used,status,eb_scheme_payments(amount,instalments)').in('status', ['running', 'ready'])
  const figs = (all ?? []).map((s: any) => ({ s, f: schemeFigures(s) }))
  const held = figs.reduce((a, x) => a + x.f.left, 0)
  const overdue = figs.filter((x) => x.f.nextDue && x.f.nextDue < today).length
  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><h1>Gold savings schemes</h1>
        <span style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>{staff.role === 'owner' && <Link className="btn" href="/schemes/plans">Plans</Link>}<Link className="btn pri" href="/schemes/join">+ Join a customer</Link></span></div>
      <p className="sub">Customers pay a fixed amount each month. When every instalment is paid, the shop&apos;s bonus is added and the balance can be used on a bill.</p>
      <div className="tiles num">
        <div className="tile"><span>Running</span><b>{figs.filter((x) => x.s.status === 'running').length}</b></div>
        <div className="tile"><span>Overdue</span><b style={{ color: overdue ? 'var(--maroon)' : '' }}>{overdue}</b></div>
        <div className="tile"><span>Ready to use</span><b>{figs.filter((x) => x.s.status === 'ready').length}</b></div>
        <div className="tile"><span>Customer money held</span><b>₹{rs(held, 0)}</b></div>
      </div>
      <div className="subtabs">{TABS.map(([k, l]) => <Link key={k} href={`/schemes?t=${k}`} className={t === k ? 'on' : ''}>{l}</Link>)}</div>
      <form className="card" style={{ display: 'flex', gap: 10, marginBottom: 14, padding: 12 }}><input type="hidden" name="t" value={t} />
        <input className="in" name="q" defaultValue={q} placeholder="Name, mobile or scheme number" aria-label="Search schemes" /><button className="btn pri">Search</button></form>
      <div className="card"><table className="t num">
        <thead><tr><th>Scheme</th><th>Plan</th><th>Customer</th><th>Paid</th><th>Months</th><th>{t === 'ready' ? 'Left to use' : 'Next due'}</th><th>Status</th></tr></thead>
        <tbody>{rows.map(({ s, f }) => {
          const late = f.nextDue && f.nextDue < today
          return <tr key={s.id}><td><Link href={`/schemes/${s.id}`}><b>{s.scheme_no}</b></Link></td><td>{s.plan_name}</td>
            <td>{s.eb_customers.name} · {s.eb_customers.phone}{late && <> · <a href={`https://wa.me/91${s.eb_customers.phone}?text=${encodeURIComponent(`Dear ${s.eb_customers.name}, your ${s.plan_name} instalment of ₹${Number(s.monthly_amount).toLocaleString('en-IN')} (scheme ${s.scheme_no}) was due on ${fmtDate(f.nextDue!)}. Thank you.`)}`} target="_blank" rel="noreferrer">WhatsApp reminder</a></>}</td>
            <td>₹{rs(f.paid, 0)}</td><td>{f.count} / {s.months}</td>
            <td style={{ color: late ? 'var(--maroon)' : '' }}>{s.status === 'running' ? fmtDate(f.nextDue!) + (late ? ' (late)' : '') : s.status === 'ready' ? '₹' + rs(f.left, 0) : '—'}</td>
            <td><span className={`tag ${s.status === 'ready' ? 'gold' : s.status === 'closed' ? 'grey' : ''}`}>{s.status === 'running' ? 'Running' : s.status === 'ready' ? 'Ready' : 'Used'}</span></td></tr>
        })}
          {!rows.length && <tr><td colSpan={7} style={{ color: 'var(--muted)' }}>No schemes here.</td></tr>}</tbody></table></div>
    </>
  )
}
