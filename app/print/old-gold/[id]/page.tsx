import { notFound } from 'next/navigation'
import { requireStaff } from '@/lib/staff'
import { loadVoucher } from '@/lib/oldgold-data'
import { rs, inWords } from '@/lib/money'
import PrintBar from '../../PrintBar'

export const dynamic = 'force-dynamic'
// 80 mm voucher: customer and shop sign it
export default async function Print({ params }: { params: { id: string } }) {
  await requireStaff()
  const d = await loadVoucher(params.id)
  if (!d) notFound()
  const { v, lines, shop } = d
  const fine = lines.reduce((a, l) => a + Number(l.fine_g), 0)
  const R = ({ k, val, b }: { k: string; val: string; b?: boolean }) => <div className="r" style={b ? { fontWeight: 700, fontSize: 14 } : {}}><span>{k}</span><span>{val}</span></div>
  return (
    <>
      <style>{`@page { size: 80mm auto; margin: 3mm } body { margin: 0; background: #e9e4dc; font: 11px Arial, sans-serif; color: #000 }
        .rc { width: 72mm; margin: 10px auto; background: #fff; padding: 4mm } .c { text-align: center } .r { display: flex; justify-content: space-between; gap: 6px }
        hr { border: 0; border-top: 1px dashed #000; margin: 5px 0 } .bar { width: 72mm; margin: 10px auto 0; display: flex; gap: 8px } .bar button { padding: 6px 12px; font-weight: 700 }
        .sg { display: flex; justify-content: space-between; margin-top: 28px } .sg span { border-top: 1px solid #000; padding-top: 3px; width: 30mm; text-align: center }
        @media print { body { background: #fff } .rc { margin: 0; width: auto; padding: 0 } .bar { display: none } }`}</style>
      <PrintBar />
      <div className="rc num">
        {v.status === 'cancelled' && <div className="c" style={{ fontWeight: 700 }}>*** CANCELLED ***</div>}
        <div className="c" style={{ fontWeight: 700, fontSize: 14 }}>{shop.shop_name}</div><div className="c">{shop.address}</div>
        <hr /><div className="c" style={{ fontWeight: 700 }}>OLD {v.metal === 'silver' ? 'SILVER' : 'GOLD'} PURCHASE VOUCHER</div>
        <R k={v.voucher_no} val={new Date(v.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })} />
        <div>From: {v.eb_customers.name} · {v.eb_customers.phone}</div>
        <hr />
        {lines.map((l) => <div key={l.id} style={{ marginBottom: 4 }}><b>{l.item}</b>
          <div>G {Number(l.gross_g).toFixed(3)}{Number(l.stone_g) > 0 && ` − St ${Number(l.stone_g).toFixed(3)}`}{Number(l.less_g) > 0 && ` − L ${Number(l.less_g).toFixed(3)}`} = N {Number(l.net_g).toFixed(3)} × {Number(l.touch_pct)}% = F {Number(l.fine_g).toFixed(3)}</div></div>)}
        <hr />
        <R k="Fine weight" val={fine.toFixed(3) + ' g'} /><R k="Rate (pure)" val={'₹' + rs(v.rate_per_g, 0) + '/g'} />
        {Number(v.deduction_pct) > 0 && <R k="Deduction" val={Number(v.deduction_pct) + '%'} />}{Number(v.less_amount) > 0 && <R k="Less" val={'₹' + rs(v.less_amount)} />}
        <R k="VALUE" val={'₹' + rs(v.value)} b />
        <div style={{ fontSize: 10 }}>{inWords(Number(v.value))}</div>
        <hr /><div style={{ fontSize: 10 }}>I sell the above old {v.metal} to the shop at the value shown. The value can be used on a purchase.</div>
        <div className="sg"><span>Customer</span><span>For shop</span></div>
      </div>
    </>
  )
}
