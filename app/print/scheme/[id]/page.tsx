import { notFound } from 'next/navigation'
import { requireStaff } from '@/lib/staff'
import { supabaseServer } from '@/lib/supabase-server'
import { withBranch } from '@/lib/shop'
import { rs, inWords } from '@/lib/money'
import { METHOD_LABEL } from '@/lib/customers'
import PrintBar from '../../PrintBar'

export const dynamic = 'force-dynamic'
// 80 mm receipt for one scheme instalment
export default async function Print({ params }: { params: { id: string } }) {
  await requireStaff()
  if (!/^\d+$/.test(params.id)) notFound()
  const sb = supabaseServer()
  const { data: p } = await sb.from('eb_scheme_payments').select('*, eb_schemes(id,scheme_no,plan_name,months,monthly_amount,eb_customers(name,phone))').eq('id', params.id).maybeSingle()
  if (!p) notFound()
  const [{ data: shopRow }, { data: all }, { data: branch }] = await Promise.all([sb.from('eb_shop').select('*').single(), sb.from('eb_scheme_payments').select('id,amount,instalments').eq('scheme_id', p.scheme_id).lte('id', p.id),
    p.branch_id ? sb.from('eb_branches').select('*').eq('id', p.branch_id).maybeSingle() : Promise.resolve({ data: null })])
  const shop = withBranch(shopRow, branch)
  const paid = (all ?? []).reduce((a, x) => a + Number(x.amount), 0), count = (all ?? []).reduce((a, x) => a + x.instalments, 0)
  const s = p.eb_schemes
  const R = ({ k, v, b }: { k: string; v: string; b?: boolean }) => <div className="r" style={b ? { fontWeight: 700, fontSize: 14 } : {}}><span>{k}</span><span>{v}</span></div>
  return (
    <>
      <style>{`@page { size: 80mm auto; margin: 3mm } body { margin: 0; background: #e9e4dc; font: 11px Arial, sans-serif; color: #000 }
        .rc { width: 72mm; margin: 10px auto; background: #fff; padding: 4mm } .c { text-align: center } .r { display: flex; justify-content: space-between; gap: 6px }
        hr { border: 0; border-top: 1px dashed #000; margin: 5px 0 } .bar { width: 72mm; margin: 10px auto 0; display: flex; gap: 8px } .bar button { padding: 6px 12px; font-weight: 700 }
        @media print { body { background: #fff } .rc { margin: 0; width: auto; padding: 0 } .bar { display: none } }`}</style>
      <PrintBar />
      <div className="rc num">
        <div className="c" style={{ fontWeight: 700, fontSize: 14 }}>{shop.shop_name}</div><div className="c">{shop.address}</div>
        <hr /><div className="c" style={{ fontWeight: 700 }}>SCHEME INSTALMENT RECEIPT</div>
        <R k={s.scheme_no} v={new Date(p.paid_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })} />
        <div>{s.eb_customers.name} · {s.eb_customers.phone}</div><div>{s.plan_name}</div>
        <hr />
        <R k={`Instalment${p.instalments > 1 ? 's' : ''} ${count - p.instalments + 1}${p.instalments > 1 ? '–' + count : ''} of ${s.months}`} v={'₹' + rs(p.amount)} b />
        <div style={{ fontSize: 10 }}>{inWords(Number(p.amount))}</div>
        <R k="Paid by" v={METHOD_LABEL[p.method] + (p.ref ? ` (${p.ref})` : '')} />
        <hr /><R k="Total paid so far" v={'₹' + rs(paid)} /><R k="Instalments left" v={String(s.months - count)} />
        <hr /><div className="c">Received by {p.by_name}. Thank you!</div>
      </div>
    </>
  )
}
