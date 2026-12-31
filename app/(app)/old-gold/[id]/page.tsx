import Link from 'next/link'
import { notFound } from 'next/navigation'
import { requireStaff } from '@/lib/staff'
import { loadVoucher } from '@/lib/oldgold-data'
import { rs } from '@/lib/money'
import { METHOD_LABEL } from '@/lib/customers'
import { PayOut, CancelVoucher } from './Actions'

export const dynamic = 'force-dynamic'
const dt = (x: string) => new Date(x).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' })

export default async function Voucher({ params, searchParams }: { params: { id: string }; searchParams: { new?: string } }) {
  const staff = await requireStaff()
  const d = await loadVoucher(params.id)
  if (!d) notFound()
  const { v, lines, payouts, uses } = d
  const left = Number(v.value) - Number(v.used) - Number(v.paid_out)
  const fine = lines.reduce((a, l) => a + Number(l.fine_g), 0), net = lines.reduce((a, l) => a + Number(l.net_g), 0)
  return (
    <div style={{ maxWidth: 1000 }}>
      <p style={{ marginBottom: 6 }}><Link href="/old-gold">← Old gold</Link></p>
      {searchParams.new && <div className="banner ok">Voucher made. Print it for the customer to sign, then use it on a bill.</div>}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <h1>{v.voucher_no}</h1>
        <span className={`tag ${v.status === 'open' ? '' : 'grey'}`}>{v.status === 'open' ? 'Open' : v.status === 'closed' ? 'Used' : 'Cancelled'}</span>
        <a className="btn" href={`/print/old-gold/${v.id}`} target="_blank" style={{ marginLeft: 'auto' }}>Print voucher</a>
      </div>
      <p className="sub">{dt(v.created_at)} · by {v.created_by_name} · <Link href={`/customers/${v.eb_customers.id}`}>{v.eb_customers.name} · {v.eb_customers.phone}</Link></p>
      {v.status === 'cancelled' && <div className="banner err">Cancelled: {v.cancel_reason}</div>}
      <div className="tiles num">
        <div className="tile"><span>Fine weight</span><b>{fine.toFixed(3)} g</b></div>
        <div className="tile"><span>Value</span><b>₹{rs(v.value)}</b>{Number(v.value) !== Number(v.computed_value) && <span style={{ display: 'inline' }}> (worked out ₹{rs(v.computed_value, 0)})</span>}</div>
        <div className="tile"><span>Used on bills</span><b>₹{rs(v.used)}</b></div>
        <div className="tile"><span>Paid out</span><b>₹{rs(v.paid_out)}</b></div>
        <div className="tile"><span>Left</span><b>₹{rs(left)}</b></div>
      </div>
      <div className="card"><table className="t num">
        <thead><tr><th>Item</th><th>Gross g</th><th>Stone g</th><th>Less g</th><th>Net g</th><th>Purity</th><th>Touch</th><th>Fine g</th><th style={{ textAlign: 'right' }}>Value</th></tr></thead>
        <tbody>{lines.map((l) => <tr key={l.id}><td>{l.item}</td><td>{Number(l.gross_g).toFixed(3)}</td><td>{Number(l.stone_g).toFixed(3)}</td><td>{Number(l.less_g).toFixed(3)}</td>
          <td>{Number(l.net_g).toFixed(3)}</td><td>{l.purity || '—'}</td><td>{Number(l.touch_pct)}%</td><td>{Number(l.fine_g).toFixed(3)}</td><td style={{ textAlign: 'right' }}>₹{rs(l.value)}</td></tr>)}
          <tr><td><b>Total</b></td><td></td><td></td><td></td><td><b>{net.toFixed(3)}</b></td><td></td><td></td><td><b>{fine.toFixed(3)}</b></td><td></td></tr></tbody></table>
        <p style={{ color: 'var(--muted)', marginTop: 10, fontSize: 13 }} className="num">Rate ₹{rs(v.rate_per_g, 0)}/g pure{Number(v.deduction_pct) > 0 && ` · deduction ${Number(v.deduction_pct)}%`}{Number(v.less_amount) > 0 && ` · less ₹${rs(v.less_amount)}`} · rounded down to ₹{v.round_to}{v.notes && ` · ${v.notes}`}</p>
      </div>
      {(uses.length > 0 || payouts.length > 0) && <div className="card" style={{ marginTop: 14 }}><b>Used</b><table className="t num" style={{ marginTop: 6 }}><tbody>
        {uses.map((u, i) => <tr key={'u' + i} style={u.eb_bills.status === 'deleted' ? { textDecoration: 'line-through', color: 'var(--muted)' } : {}}><td>{dt(u.eb_bills.created_at)}</td><td>On bill <Link href={`/bills/${u.eb_bills.id}`}>{u.eb_bills.bill_no}</Link></td><td style={{ textAlign: 'right' }}>₹{rs(u.amount)}</td></tr>)}
        {payouts.map((p) => <tr key={p.id}><td>{dt(p.at)}</td><td>Paid out by {METHOD_LABEL[p.method]}{p.ref && ` (${p.ref})`} · {p.by_name}</td><td style={{ textAlign: 'right' }}>₹{rs(p.amount)}</td></tr>)}
      </tbody></table></div>}
      {v.status === 'open' && staff.role !== 'cashier' && <div className="grid2" style={{ marginTop: 14 }}><PayOut id={v.id} left={left} />{Number(v.used) === 0 && Number(v.paid_out) === 0 && <CancelVoucher id={v.id} />}</div>}
    </div>
  )
}
