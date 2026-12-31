import Link from 'next/link'
import { notFound } from 'next/navigation'
import { requireStaff } from '@/lib/staff'
import { loadBill } from '@/lib/bill-data'
import { rs } from '@/lib/money'
import DeleteBill from './DeleteBill'
import BillLink from './BillLink'
import { qrSvg } from '@/lib/qr'
import { payLabel } from '@/components/InvoiceDoc'

export const dynamic = 'force-dynamic'

export default async function BillView({ params }: { params: { id: string } }) {
  const staff = await requireStaff()
  const b = await loadBill(params.id)
  if (!b) notFound()
  const { bill, lines } = b
  const pays = b.doc.payments as any[]
  return (
    <>
      <p style={{ marginBottom: 6 }}><Link href={`/bills?d=${bill.bill_date}`}>← Bills</Link></p>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
        <h1>{bill.bill_no}</h1>
        {bill.status === 'deleted' ? <span className="tag" style={{ background: '#f3e9ec', color: 'var(--maroon)' }}>Deleted</span> : <span className="tag">Done</span>}
        <span style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
          <a className="btn" href={`/print/receipt/${bill.id}`} target="_blank">Print receipt</a><a className="btn" href={`/print/invoice/${bill.id}`} target="_blank">A4 invoice</a>
        </span>
      </div>
      <p className="sub">{new Date(bill.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' })} · by {bill.created_by_name} · {bill.customer_id ? <Link href={`/customers/${bill.customer_id}`}>{bill.customer_name || bill.customer_phone}</Link> : bill.customer_name || 'Cash sale'}{bill.customer_phone && ` · ${bill.customer_phone}`}{Number(bill.points_earned) > 0 && ` · earned ${bill.points_earned} points`}</p>
      {bill.status === 'deleted' && <div className="banner err">Deleted by {bill.deleted_by_name} on {new Date(bill.deleted_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' })}. Reason: {bill.delete_reason}</div>}
      <div className="card"><table className="t num">
        <thead><tr><th>Tag</th><th>Item</th><th>Net g</th><th>Rate</th><th>VA</th><th>Making</th><th>Stones</th><th style={{ textAlign: 'right' }}>Value</th></tr></thead>
        <tbody>{lines.map((l) => <tr key={l.id}><td>{l.tag}</td><td>{l.item_name} {l.purity_code}</td><td>{l.net_g ? Number(l.net_g).toFixed(3) : '—'}</td><td>{l.rate_per_g ? '₹' + rs(l.rate_per_g, 0) : 'MRP ₹' + rs(l.mrp)}</td>
          <td>{l.pricing === 'weight' ? `${Number(l.va_pct)}% · ₹${rs(l.va_value)}` : '—'}</td><td>{Number(l.making_value) ? '₹' + rs(l.making_value) : '—'}</td><td>{Number(l.stone_value) ? '₹' + rs(l.stone_value) : '—'}</td><td style={{ textAlign: 'right' }}>₹{rs(l.line_value)}</td></tr>)}</tbody>
      </table>
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 12 }} className="num"><table style={{ minWidth: 300 }}><tbody>
          {Number(bill.discount) > 0 && <tr><td>Discount</td><td style={{ textAlign: 'right' }}>−₹{rs(bill.discount)}</td></tr>}
          <tr><td>Taxable</td><td style={{ textAlign: 'right' }}>₹{rs(bill.taxable)}</td></tr>
          <tr><td>GST</td><td style={{ textAlign: 'right' }}>₹{rs(Number(bill.cgst) + Number(bill.sgst) + Number(bill.igst))}</td></tr>
          <tr><td>Round off</td><td style={{ textAlign: 'right' }}>{rs(bill.round_off)}</td></tr>
          <tr><td><b>Total</b></td><td style={{ textAlign: 'right' }}><b>₹{rs(bill.total)}</b></td></tr>
          <tr><td style={{ color: 'var(--muted)' }}>Paid</td><td style={{ textAlign: 'right', color: 'var(--muted)' }}>{pays.map((p) => `${payLabel(p)} ₹${rs(p.amount)}`).join(' + ')}</td></tr>
        </tbody></table></div>
      </div>
      {b.shop?.bill_link_on && <BillLink id={bill.id} link={b.link} qr={b.link ? qrSvg(b.link, 110) : ''} off={bill.share_off} canChange={staff.role !== 'cashier'} />}
      {bill.status === 'completed' && staff.role !== 'cashier' && <DeleteBill id={bill.id} no={bill.bill_no} total={Number(bill.total)} />}
    </>
  )
}
