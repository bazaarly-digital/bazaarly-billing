import Link from 'next/link'
import { requireStaff } from '@/lib/staff'
import { supabaseServer } from '@/lib/supabase-server'
import { rs } from '@/lib/money'
import { tierFor } from '@/lib/customers'

export const dynamic = 'force-dynamic'

export default async function Customers({ searchParams }: { searchParams: { q?: string; f?: string } }) {
  await requireStaff()
  const q = (searchParams.q ?? '').trim().replace(/[^A-Za-z0-9 .]/g, '')
  const f = searchParams.f ?? ''
  const sb = supabaseServer()
  let query = sb.from('eb_customer_summary').select('id,phone,name,visits,spent_12m,last_visit,points,dues,old_gold_open').limit(300)
  if (q) query = query.or(`phone.ilike.%${q}%,name.ilike.%${q}%`)
  if (f === 'dues') query = query.gt('dues', 0)
  query = f === 'dues' ? query.order('dues', { ascending: false }) : query.order('last_visit', { ascending: false, nullsFirst: false })
  const [{ data: rows }, { data: shop }] = await Promise.all([query, sb.from('eb_shop').select('tiers,points_per_100').eq('id', 1).single()])
  const { data: all } = await sb.from('eb_customer_summary').select('dues')
  const totalDues = (all ?? []).reduce((a, r) => a + Math.max(0, Number(r.dues)), 0)
  const owing = (all ?? []).filter((r) => Number(r.dues) > 0).length
  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center' }}><h1>Customers</h1><Link className="btn pri" href="/customers/new" style={{ marginLeft: 'auto' }}>+ New customer</Link></div>
      <p className="sub">Customers are saved when a bill, old gold voucher or scheme has their mobile number.</p>
      <div className="tiles num">
        <div className="tile"><span>Customers</span><b>{all?.length ?? 0}</b></div>
        <div className="tile"><span>Dues to collect</span><b>₹{rs(totalDues, 0)}</b> <span style={{ display: 'inline' }}>from {owing}</span></div>
      </div>
      <div className="subtabs"><Link href="/customers" className={f ? '' : 'on'}>All</Link><Link href="/customers?f=dues" className={f === 'dues' ? 'on' : ''}>Owe dues</Link></div>
      <form className="card" style={{ display: 'flex', gap: 10, marginBottom: 14, padding: 12 }}>
        {f && <input type="hidden" name="f" value={f} />}
        <input className="in" name="q" defaultValue={q} placeholder="Search name or mobile" aria-label="Search customers" /><button className="btn pri">Search</button>
      </form>
      <div className="card"><table className="t num">
        <thead><tr><th>Name</th><th>Mobile</th><th>Visits</th><th>Spent (12 months)</th><th>Last visit</th>{Number(shop?.points_per_100) > 0 && <th>Points</th>}<th style={{ textAlign: 'right' }}>Dues</th></tr></thead>
        <tbody>{(rows ?? []).map((r) => {
          const tier = tierFor(Number(r.spent_12m), shop?.tiers)
          return <tr key={r.id}>
            <td><Link href={`/customers/${r.id}`}><b>{r.name || '—'}</b></Link> {tier && <span className="tag gold">{tier}</span>} {Number(r.old_gold_open) > 0 && <span className="tag">Old gold ₹{rs(r.old_gold_open, 0)}</span>}</td>
            <td>{r.phone}</td><td>{r.visits}</td><td>₹{rs(r.spent_12m, 0)}</td>
            <td>{r.last_visit ? new Date(r.last_visit).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'}</td>
            {Number(shop?.points_per_100) > 0 && <td>{r.points}</td>}
            <td style={{ textAlign: 'right', color: Number(r.dues) > 0 ? 'var(--maroon)' : '' }}>{Number(r.dues) > 0 ? '₹' + rs(r.dues) : '—'}</td></tr>
        })}
          {!rows?.length && <tr><td colSpan={7} style={{ color: 'var(--muted)' }}>No customers{q ? ' match' : ' yet'}.</td></tr>}</tbody>
      </table></div>
    </>
  )
}
