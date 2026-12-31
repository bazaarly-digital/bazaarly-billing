import Link from 'next/link'
import { notFound } from 'next/navigation'
import { requireStaff } from '@/lib/staff'
import { supabaseServer } from '@/lib/supabase-server'
import { rs } from '@/lib/money'
import { tierFor, METHOD_LABEL } from '@/lib/customers'
import CustomerForm from '../CustomerForm'
import { CollectDues, AdjustPoints } from './Actions'

export const dynamic = 'force-dynamic'
const d = (x: string) => new Date(x).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric' })

export default async function CustomerPage({ params, searchParams }: { params: { id: string }; searchParams: { edit?: string } }) {
  const staff = await requireStaff()
  if (!/^[0-9a-f-]{36}$/.test(params.id)) notFound()
  const sb = supabaseServer()
  const { data: c } = await sb.from('eb_customer_summary').select('*').eq('id', params.id).maybeSingle()
  if (!c) notFound()
  const [{ data: shop }, { data: bills }, { data: og }, { data: sch }, { data: pts }, { data: duePays }] = await Promise.all([
    sb.from('eb_shop').select('tiers,points_per_100,point_value').eq('id', 1).single(),
    sb.from('eb_bills').select('id,bill_no,created_at,total,status,eb_bill_payments(method,amount)').eq('customer_id', c.id).order('created_at', { ascending: false }).limit(100),
    sb.from('eb_old_gold').select('id,voucher_no,created_at,value,used,paid_out,status').eq('customer_id', c.id).order('created_at', { ascending: false }),
    sb.from('eb_schemes').select('id,scheme_no,plan_name,status,months,monthly_amount,bonus_given,used').eq('customer_id', c.id).order('scheme_no', { ascending: false }),
    sb.from('eb_points').select('id,change,reason,by_name,at').eq('customer_id', c.id).order('at', { ascending: false }).limit(100),
    sb.from('eb_due_payments').select('id,amount,method,ref,at,by_name').eq('customer_id', c.id).order('at', { ascending: false })])
  const tier = tierFor(Number(c.spent_12m), shop?.tiers)
  const pointsOn = Number(shop?.points_per_100) > 0 || (pts?.length ?? 0) > 0
  const dueBills = (bills ?? []).filter((b) => b.status === 'completed').flatMap((b) => (b.eb_bill_payments as any[]).filter((p) => p.method === 'dues').map((p) => ({ at: b.created_at, text: `Bill ${b.bill_no}`, amt: Number(p.amount), id: b.id })))
  const dueRows = [...dueBills.map((x) => ({ ...x, kind: 'due' })), ...(duePays ?? []).map((p) => ({ at: p.at, text: `Paid by ${METHOD_LABEL[p.method]}${p.ref ? ` (${p.ref})` : ''} · ${p.by_name}`, amt: -Number(p.amount), id: '', kind: 'paid' }))]
    .sort((a, b) => b.at.localeCompare(a.at))
  return (
    <>
      <p style={{ marginBottom: 6 }}><Link href="/customers">← Customers</Link></p>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <h1>{c.name || c.phone}</h1>{tier && <span className="tag gold">{tier}</span>}
        <span style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
          <Link className="btn" href={`/old-gold/new?phone=${c.phone}`}>Take old gold</Link><Link className="btn" href={`/schemes/join?phone=${c.phone}`}>Join scheme</Link>
          <Link className="btn" href={searchParams.edit ? `/customers/${c.id}` : `/customers/${c.id}?edit=1`}>{searchParams.edit ? 'Close edit' : 'Edit'}</Link>
        </span>
      </div>
      <p className="sub num">{c.phone}{c.address && ` · ${c.address}`}{c.pan && ` · PAN ${c.pan}`}{c.birthday && ` · Birthday ${new Date(c.birthday).toLocaleDateString('en-IN', { day: 'numeric', month: 'long' })}`}</p>
      {searchParams.edit && <div style={{ maxWidth: 760, marginBottom: 14 }}><CustomerForm c={c} /></div>}
      <div className="tiles num">
        <div className="tile"><span>Visits</span><b>{c.visits}</b></div>
        <div className="tile"><span>Spent, 12 months</span><b>₹{rs(c.spent_12m, 0)}</b></div>
        <div className="tile"><span>Spent, all time</span><b>₹{rs(c.spent_all, 0)}</b></div>
        {pointsOn && <div className="tile"><span>Points</span><b>{c.points}</b>{Number(shop?.point_value) > 0 && <span style={{ display: 'inline' }}> = ₹{rs(c.points * Number(shop?.point_value), 0)}</span>}</div>}
        <div className="tile" style={Number(c.dues) > 0 ? { borderColor: '#e7b9c5' } : {}}><span>Dues</span><b style={{ color: Number(c.dues) > 0 ? 'var(--maroon)' : '' }}>₹{rs(c.dues)}</b></div>
        {Number(c.old_gold_open) > 0 && <div className="tile"><span>Old gold to use</span><b>₹{rs(c.old_gold_open, 0)}</b></div>}
      </div>
      <div className="grid2" style={{ alignItems: 'start' }}>
        <div className="card"><b>Bills</b><table className="t num" style={{ marginTop: 8 }}><tbody>
          {(bills ?? []).map((b) => <tr key={b.id} style={b.status === 'deleted' ? { color: 'var(--muted)', textDecoration: 'line-through' } : {}}>
            <td><Link href={`/bills/${b.id}`}>{b.bill_no}</Link></td><td>{d(b.created_at)}</td><td style={{ textAlign: 'right' }}>₹{rs(b.total)}</td></tr>)}
          {!bills?.length && <tr><td style={{ color: 'var(--muted)' }}>No bills yet.</td></tr>}</tbody></table></div>
        <div className="card"><b>Dues</b>
          {Number(c.dues) > 0 && <CollectDues id={c.id} due={Number(c.dues)} />}
          <table className="t num" style={{ marginTop: 8 }}><tbody>
            {dueRows.map((r, i) => <tr key={i}><td>{d(r.at)}</td><td>{r.id ? <Link href={`/bills/${r.id}`}>{r.text}</Link> : r.text}</td>
              <td style={{ textAlign: 'right', color: r.amt > 0 ? 'var(--maroon)' : 'var(--green)' }}>{r.amt > 0 ? '+' : '−'}₹{rs(Math.abs(r.amt))}</td></tr>)}
            {!dueRows.length && <tr><td style={{ color: 'var(--muted)' }}>No dues.</td></tr>}</tbody></table></div>
        <div className="card"><b>Old gold vouchers</b><table className="t num" style={{ marginTop: 8 }}><tbody>
          {(og ?? []).map((v) => <tr key={v.id}><td><Link href={`/old-gold/${v.id}`}>{v.voucher_no}</Link></td><td>{d(v.created_at)}</td><td>₹{rs(v.value, 0)}</td>
            <td>{v.status === 'open' ? <span className="tag">₹{rs(Number(v.value) - Number(v.used) - Number(v.paid_out), 0)} left</span> : <span className="tag grey">{v.status === 'closed' ? 'Used' : 'Cancelled'}</span>}</td></tr>)}
          {!og?.length && <tr><td style={{ color: 'var(--muted)' }}>None.</td></tr>}</tbody></table></div>
        <div className="card"><b>Schemes</b><table className="t num" style={{ marginTop: 8 }}><tbody>
          {(sch ?? []).map((s) => <tr key={s.id}><td><Link href={`/schemes/${s.id}`}>{s.scheme_no}</Link></td><td>{s.plan_name}</td>
            <td><span className={`tag ${s.status === 'ready' ? 'gold' : s.status === 'closed' ? 'grey' : ''}`}>{s.status === 'running' ? 'Running' : s.status === 'ready' ? 'Ready to use' : 'Used'}</span></td></tr>)}
          {!sch?.length && <tr><td style={{ color: 'var(--muted)' }}>None.</td></tr>}</tbody></table></div>
        {pointsOn && <div className="card"><b>Points history</b>
          {staff.role === 'owner' && <AdjustPoints id={c.id} />}
          <table className="t num" style={{ marginTop: 8 }}><tbody>
            {(pts ?? []).map((p) => <tr key={p.id}><td>{d(p.at)}</td><td>{p.reason}</td><td style={{ textAlign: 'right', color: p.change > 0 ? 'var(--green)' : 'var(--maroon)' }}>{p.change > 0 ? '+' : ''}{p.change}</td></tr>)}
            {!pts?.length && <tr><td style={{ color: 'var(--muted)' }}>No points yet.</td></tr>}</tbody></table></div>}
      </div>
    </>
  )
}
