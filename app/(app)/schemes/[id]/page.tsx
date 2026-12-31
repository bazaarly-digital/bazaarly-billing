import Link from 'next/link'
import { notFound } from 'next/navigation'
import { requireStaff } from '@/lib/staff'
import { supabaseServer } from '@/lib/supabase-server'
import { todayIST } from '@/lib/rates'
import { rs } from '@/lib/money'
import { METHOD_LABEL } from '@/lib/customers'
import { schemeFigures, bonusText, fmtDate } from '@/lib/schemes'
import { PayInstalment, CloseEarly } from './Actions'

export const dynamic = 'force-dynamic'
export default async function Scheme({ params, searchParams }: { params: { id: string }; searchParams: { new?: string } }) {
  const staff = await requireStaff()
  if (!/^[0-9a-f-]{36}$/.test(params.id)) notFound()
  const sb = supabaseServer()
  const { data: s } = await sb.from('eb_schemes').select('*, eb_customers(id,name,phone), eb_scheme_payments(*)').eq('id', params.id).maybeSingle()
  if (!s) notFound()
  const { data: uses } = await sb.from('eb_bill_payments').select('amount, eb_bills(id,bill_no,created_at,status)').eq('scheme_id', s.id)
  const pays = [...s.eb_scheme_payments].sort((a: any, b: any) => a.id - b.id)
  const f = schemeFigures(s)
  const late = f.nextDue && f.nextDue < todayIST()
  return (
    <div style={{ maxWidth: 1000 }}>
      <p style={{ marginBottom: 6 }}><Link href="/schemes">← Schemes</Link></p>
      {searchParams.new && <div className="banner ok">Payment saved. <a href={`/print/scheme/${searchParams.new}`} target="_blank">Print receipt</a></div>}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><h1>{s.scheme_no}</h1>
        <span className={`tag ${s.status === 'ready' ? 'gold' : s.status === 'closed' ? 'grey' : ''}`}>{s.status === 'running' ? 'Running' : s.status === 'ready' ? 'Ready to use' : 'Used'}</span>
        {s.closed_early && <span className="tag red">Closed early</span>}</div>
      <p className="sub">{s.plan_name} · ₹{rs(s.monthly_amount, 0)} × {s.months} · {bonusText(s.bonus_type, s.bonus_value, s.monthly_amount)} · joined {fmtDate(s.joined_on)} · <Link href={`/customers/${s.eb_customers.id}`}>{s.eb_customers.name} · {s.eb_customers.phone}</Link></p>
      {s.closed_early && <div className="banner warn">Closed early: {s.close_reason}. No bonus.</div>}
      <div className="tiles num">
        <div className="tile"><span>Paid</span><b>₹{rs(f.paid, 0)}</b></div>
        <div className="tile"><span>Instalments</span><b>{f.count} / {s.months}</b></div>
        {s.status === 'running' && <div className="tile"><span>Next due</span><b style={{ color: late ? 'var(--maroon)' : '' }}>{fmtDate(f.nextDue!)}</b></div>}
        {s.status !== 'running' && <div className="tile"><span>Bonus added</span><b>₹{rs(s.bonus_given, 0)}</b></div>}
        <div className="tile"><span>{s.status === 'running' ? 'Can buy for, at the end' : 'Left to use'}</span>
          <b>₹{rs(s.status === 'running' ? Number(s.monthly_amount) * s.months + (s.bonus_type === 'instalments' ? Number(s.bonus_value) * Number(s.monthly_amount) : s.bonus_type === 'fixed' ? Number(s.bonus_value) : 0) : f.left, 0)}</b></div>
      </div>
      {s.status === 'ready' && <div className="banner ok">Ready: on the Bill screen enter {s.eb_customers.phone} and pick this scheme to use ₹{rs(f.left, 0)}.</div>}
      <div className="grid2" style={{ alignItems: 'start' }}>
        <div className="card"><b>Payments</b><table className="t num" style={{ marginTop: 6 }}><tbody>
          {pays.map((p: any) => <tr key={p.id}><td>{new Date(p.paid_at).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric' })}</td>
            <td>{p.instalments} × · {METHOD_LABEL[p.method]}{p.ref && ` (${p.ref})`} · {p.by_name}</td><td style={{ textAlign: 'right' }}>₹{rs(p.amount, 0)}</td>
            <td><a href={`/print/scheme/${p.id}`} target="_blank">Receipt</a></td></tr>)}
          {(uses ?? []).map((u: any, i: number) => <tr key={'u' + i} style={u.eb_bills.status === 'deleted' ? { textDecoration: 'line-through', color: 'var(--muted)' } : {}}>
            <td>{new Date(u.eb_bills.created_at).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric' })}</td>
            <td>Used on bill <Link href={`/bills/${u.eb_bills.id}`}>{u.eb_bills.bill_no}</Link></td><td style={{ textAlign: 'right' }}>−₹{rs(u.amount, 0)}</td><td></td></tr>)}
        </tbody></table></div>
        {s.status === 'running' && <div>
          <PayInstalment id={s.id} monthly={Number(s.monthly_amount)} left={s.months - f.count} />
          {staff.role !== 'cashier' && <CloseEarly id={s.id} paid={f.paid} />}
        </div>}
      </div>
    </div>
  )
}
