import { notFound } from 'next/navigation'
import { requireStaff } from '@/lib/staff'
import { supabaseServer } from '@/lib/supabase-server'
import PrintBar from '../../PrintBar'

export const dynamic = 'force-dynamic'
const d = (x: string) => new Date(x).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric' })
const NAME: Record<string, string> = { starter: 'Starter', standard: 'Standard', pro: 'Pro' }

// Bazaarly's receipt for a plan payment. Not a tax invoice: Bazaarly is not GST registered yet (decision 115).
export default async function Receipt({ params }: { params: { id: string } }) {
  await requireStaff(['owner'])
  if (!/^[0-9a-f-]{36}$/.test(params.id)) notFound()
  const sb = supabaseServer()
  const [{ data: p }, { data: shop }] = await Promise.all([sb.from('eb_payments').select('*').eq('id', params.id).eq('status', 'paid').maybeSingle(), sb.from('eb_shop').select('shop_name,address,owner_phone').single()])
  if (!p) notFound()
  const R = ({ k, v }: { k: string; v: string }) => <tr><td style={{ padding: '6px 0', color: '#555' }}>{k}</td><td style={{ padding: '6px 0', textAlign: 'right' }}>{v}</td></tr>
  return <>
    <style>{`@page { size: A5; margin: 12mm } body { background: #e9e4dc; font: 13px Arial, sans-serif; color: #000 } .doc { background: #fff; width: 148mm; margin: 16px auto; padding: 12mm; box-sizing: border-box } @media print { body { background: #fff } .doc { margin: 0; width: auto; padding: 0 } }`}</style>
    <PrintBar />
    <div className="doc">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}><b style={{ fontSize: 18 }}>Bazaarly Digital Technology</b><b>PAYMENT RECEIPT</b></div>
      <div style={{ color: '#555', marginTop: 2 }}>{process.env.BAZAARLY_RECEIPT_ADDRESS || 'Bengaluru, Karnataka'}</div>
      <hr style={{ margin: '12px 0' }} />
      <table style={{ width: '100%', borderCollapse: 'collapse' }}><tbody>
        <R k="Receipt no." v={p.receipt_no} /><R k="Date" v={d(p.paid_at)} />
        <R k="Received from" v={shop?.shop_name ?? ''} />
        <R k="For" v={`Ease Bill ${NAME[p.plan]} plan, ${p.period === 'year' ? 'yearly' : 'monthly'}${p.extra_branches ? `, ${p.extra_branches} extra branch${p.extra_branches > 1 ? 'es' : ''}` : ''}`} />
        <R k="Period" v={`${d(p.period_start)} to ${d(p.period_end)}`} />
        {p.credit_paise > 0 && <R k="Less unused days of the earlier plan" v={'− ₹' + (p.credit_paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2 })} />}
        <R k="Paid by" v={p.kind === 'manual' ? `${p.method === 'cash' ? 'Cash' : p.method === 'bank' ? 'Bank transfer' : 'UPI'} to Bazaarly${p.reference ? ` (ref. ${p.reference})` : ''}` : `${p.kind === 'autopay' ? 'Auto-pay' : 'Online'}${p.method ? ` (${p.method === 'upi' ? 'UPI' : p.method === 'card' ? 'card' : p.method === 'netbanking' ? 'net banking' : p.method})` : ''} via Razorpay`} />
        <tr><td style={{ padding: '10px 0', fontWeight: 700, fontSize: 15, borderTop: '1px solid #000' }}>Amount received</td><td style={{ padding: '10px 0', textAlign: 'right', fontWeight: 700, fontSize: 15, borderTop: '1px solid #000' }}>₹{(p.amount_paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td></tr>
      </tbody></table>
      <p style={{ fontSize: 11.5, color: '#555', marginTop: 14 }}>This is a receipt, not a tax invoice. Bazaarly Digital Technology is not registered under GST, so no GST has been charged.</p>
    </div>
  </>
}
