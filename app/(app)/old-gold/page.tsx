import Link from 'next/link'
import { requireStaff } from '@/lib/staff'
import { supabaseServer } from '@/lib/supabase-server'
import { rs } from '@/lib/money'

export const dynamic = 'force-dynamic'
export default async function OldGold({ searchParams }: { searchParams: { f?: string; q?: string } }) {
  await requireStaff()
  const f = searchParams.f === 'all' ? 'all' : 'open'
  const q = (searchParams.q ?? '').trim().replace(/[^A-Za-z0-9/ ]/g, '')
  const sb = supabaseServer()
  let query = sb.from('eb_old_gold').select('id,voucher_no,created_at,metal,rate_per_g,value,used,paid_out,status,eb_customers!inner(name,phone),eb_old_gold_lines(net_g,fine_g)').order('created_at', { ascending: false }).limit(300)
  if (f === 'open') query = query.eq('status', 'open')
  if (q) query = /^\d+$/.test(q) ? query.ilike('eb_customers.phone', `%${q}%`) : query.or(`voucher_no.ilike.%${q}%`)
  const { data: rows } = await query
  const { data: open } = await sb.from('eb_old_gold').select('value,used,paid_out').eq('status', 'open')
  const left = (open ?? []).reduce((a, v) => a + Number(v.value) - Number(v.used) - Number(v.paid_out), 0)
  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center' }}><h1>Old gold / silver</h1><Link className="btn pri" href="/old-gold/new" style={{ marginLeft: 'auto' }}>+ Take old gold</Link></div>
      <p className="sub">An open voucher can be used on a new bill for the same customer. The owner or a manager can pay it out instead.</p>
      <div className="tiles num"><div className="tile"><span>Open vouchers</span><b>{open?.length ?? 0}</b></div><div className="tile"><span>Still to use</span><b>₹{rs(left, 0)}</b></div></div>
      <div className="subtabs"><Link href="/old-gold" className={f === 'open' ? 'on' : ''}>Open</Link><Link href="/old-gold?f=all" className={f === 'all' ? 'on' : ''}>All</Link></div>
      <form className="card" style={{ display: 'flex', gap: 10, marginBottom: 14, padding: 12 }}>
        {f === 'all' && <input type="hidden" name="f" value="all" />}
        <input className="in" name="q" defaultValue={q} placeholder="Voucher number or customer mobile" aria-label="Search vouchers" /><button className="btn pri">Search</button></form>
      <div className="card"><table className="t num">
        <thead><tr><th>Voucher</th><th>Date</th><th>Customer</th><th>Net g</th><th>Fine g</th><th>Rate/g</th><th style={{ textAlign: 'right' }}>Value</th><th style={{ textAlign: 'right' }}>Left</th></tr></thead>
        <tbody>{(rows ?? []).map((v: any) => {
          const net = v.eb_old_gold_lines.reduce((a: number, l: any) => a + Number(l.net_g), 0), fine = v.eb_old_gold_lines.reduce((a: number, l: any) => a + Number(l.fine_g), 0)
          const lft = Number(v.value) - Number(v.used) - Number(v.paid_out)
          return <tr key={v.id}><td><Link href={`/old-gold/${v.id}`}><b>{v.voucher_no}</b></Link></td>
            <td>{new Date(v.created_at).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short' })}</td>
            <td>{v.eb_customers.name} · {v.eb_customers.phone}</td><td>{net.toFixed(3)}</td><td>{fine.toFixed(3)}</td><td>₹{rs(v.rate_per_g, 0)}</td>
            <td style={{ textAlign: 'right' }}>₹{rs(v.value)}</td>
            <td style={{ textAlign: 'right' }}>{v.status === 'open' ? '₹' + rs(lft) : <span className="tag grey">{v.status === 'closed' ? 'Used' : 'Cancelled'}</span>}</td></tr>
        })}
          {!rows?.length && <tr><td colSpan={8} style={{ color: 'var(--muted)' }}>No vouchers.</td></tr>}</tbody></table></div>
    </>
  )
}
