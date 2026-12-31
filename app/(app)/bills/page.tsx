import Link from 'next/link'
import { requireStaff } from '@/lib/staff'
import { supabaseServer } from '@/lib/supabase-server'
import { todayIST } from '@/lib/rates'
import { rs } from '@/lib/money'

export const dynamic = 'force-dynamic'

export default async function BillsPage({ searchParams }: { searchParams: { d?: string; q?: string } }) {
  await requireStaff()
  const day = /^\d{4}-\d{2}-\d{2}$/.test(searchParams.d ?? '') ? searchParams.d! : todayIST()
  const q = (searchParams.q ?? '').trim().replace(/[^A-Za-z0-9/ ]/g, '')
  const sb = supabaseServer()
  let query = sb.from('eb_bills').select('id,bill_no,created_at,customer_name,customer_phone,total,status,created_by_name').order('seq', { ascending: false }).limit(300)
  query = q ? query.or(`bill_no.ilike.%${q}%,customer_phone.ilike.%${q}%,customer_name.ilike.%${q}%`) : query.eq('bill_date', day)
  const { data: bills } = await query
  const ids = (bills ?? []).map((b) => b.id)
  const { data: pays } = ids.length ? await sb.from('eb_bill_payments').select('bill_id,method,amount').in('bill_id', ids) : { data: [] }
  const live = (bills ?? []).filter((b) => b.status === 'completed')
  const by = (m: string) => (pays ?? []).filter((p) => p.method === m && live.some((b) => b.id === p.bill_id)).reduce((a, p) => a + Number(p.amount), 0)
  return (
    <>
      <h1>Bills</h1>
      <p className="sub">{q ? `Bills matching “${q}”` : `Bills on ${new Date(day + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}`}. Deleted bills stay in the list with their number, as GST needs.</p>
      <form className="card" style={{ display: 'flex', gap: 10, marginBottom: 14, padding: 12 }}>
        <input className="in" type="date" name="d" defaultValue={day} aria-label="Date" style={{ maxWidth: 200 }} />
        <input className="in" name="q" defaultValue={q} placeholder="Or search bill number, customer name or mobile" aria-label="Search bills" />
        <button className="btn pri">Show</button>
      </form>
      {!q && <div style={{ display: 'flex', gap: 12, marginBottom: 14, flexWrap: 'wrap' }} className="num">
        {[['Bills', String(live.length)], ['Sales', '₹' + rs(live.reduce((a, b) => a + Number(b.total), 0), 0)], ['Cash', '₹' + rs(by('cash'), 0)], ['UPI', '₹' + rs(by('upi'), 0)], ['Card', '₹' + rs(by('card'), 0)], ['Old gold', '₹' + rs(by('old_gold'), 0)], ['Scheme', '₹' + rs(by('scheme'), 0)], ['Dues given', '₹' + rs(by('dues'), 0)]].map(([k, v]) =>
          <div key={k} className="card" style={{ padding: '12px 16px', minWidth: 140 }}><div style={{ color: 'var(--muted)', fontSize: 12.5 }}>{k}</div><b style={{ fontSize: 18 }}>{v}</b></div>)}
      </div>}
      <div className="card"><table className="t num">
        <thead><tr><th>Bill no.</th><th>Time</th><th>Customer</th><th>By</th><th style={{ textAlign: 'right' }}>Total</th><th>Status</th></tr></thead>
        <tbody>{(bills ?? []).map((b) => (
          <tr key={b.id} style={b.status === 'deleted' ? { color: 'var(--muted)', textDecoration: 'line-through' } : {}}>
            <td><Link href={`/bills/${b.id}`}><b>{b.bill_no}</b></Link></td>
            <td>{new Date(b.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', ...(q ? { day: 'numeric', month: 'short' } : {}), hour: '2-digit', minute: '2-digit' })}</td>
            <td>{b.customer_name || 'Cash sale'}{b.customer_phone && <span style={{ color: 'var(--muted)' }}> · {b.customer_phone}</span>}</td><td>{b.created_by_name}</td>
            <td style={{ textAlign: 'right' }}>₹{rs(b.total)}</td><td>{b.status === 'deleted' ? <span className="tag" style={{ background: '#f3e9ec', color: 'var(--maroon)' }}>Deleted</span> : <span className="tag">Done</span>}</td>
          </tr>))}
          {!bills?.length && <tr><td colSpan={6} style={{ color: 'var(--muted)' }}>No bills.</td></tr>}</tbody>
      </table></div>
    </>
  )
}
