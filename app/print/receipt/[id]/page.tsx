import { notFound } from 'next/navigation'
import { requireStaff } from '@/lib/staff'
import { loadBill } from '@/lib/bill-data'
import { rs, inWords } from '@/lib/money'
import PrintBar from '../../PrintBar'
import { payLabel } from '@/components/InvoiceDoc'
import { qrSvg } from '@/lib/qr'

export const dynamic = 'force-dynamic'

// 80 mm thermal receipt
export default async function Receipt({ params }: { params: { id: string } }) {
  await requireStaff()
  const b = await loadBill(params.id)
  if (!b) notFound()
  const { bill, lines, shop } = b
  const pays = b.doc.payments as any[]
  const R = ({ k, v, b: bold }: { k: string; v: string; b?: boolean }) => <div className="r" style={bold ? { fontWeight: 700, fontSize: 14 } : {}}><span>{k}</span><span>{v}</span></div>
  return (
    <>
      <style>{`@page { size: 80mm auto; margin: 3mm } body { margin: 0; background: #e9e4dc; font: 11px Arial, sans-serif; color: #000 }
        .rc { width: 72mm; margin: 10px auto; background: #fff; padding: 4mm } .c { text-align: center } .r { display: flex; justify-content: space-between; gap: 6px }
        hr { border: 0; border-top: 1px dashed #000; margin: 5px 0 } .bar { width: 72mm; margin: 10px auto 0; display: flex; gap: 8px } .bar button { padding: 6px 12px; font-weight: 700 }
        @media print { body { background: #fff } .rc { margin: 0; width: auto; padding: 0 } .bar { display: none } }`}</style>
      <PrintBar />
      <div className="rc">
        {bill.status === 'deleted' && <div className="c" style={{ fontWeight: 700, fontSize: 14 }}>*** DELETED BILL ***</div>}
        <div className="c" style={{ fontWeight: 700, fontSize: 14 }}>{shop.shop_name}</div>
        <div className="c">{shop.address}</div>{shop.phone && <div className="c">Ph {shop.phone}</div>}<div className="c">GSTIN {shop.gstin}</div>
        <hr /><div className="c" style={{ fontWeight: 700 }}>TAX INVOICE</div>
        <R k={bill.bill_no} v={new Date(bill.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })} />
        {bill.customer_name && <div>Customer: {bill.customer_name}</div>}
        <div>Rate/g: {Object.entries(bill.rates ?? {}).map(([k, v]) => `${k} ₹${rs(v as number, 0)}`).join(', ') || '—'}</div>
        <hr />
        {lines.map((l) => <div key={l.id} style={{ marginBottom: 5 }}>
          <div className="r"><b>{l.item_name}</b><b>{rs(l.line_value)}</b></div>
          {l.pricing === 'weight' ? <div>{l.tag} · {l.purity_code} · N {Number(l.net_g).toFixed(3)}g · VA {Number(l.va_pct)}%{Number(l.making_value) ? ` · Mk ${rs(l.making_value)}` : ''}{Number(l.stone_value) ? ` · St ${rs(l.stone_value)}` : ''}{l.huid ? ` · HUID ${l.huid}` : ''}</div>
            : <div>{l.tag} · MRP {rs(l.mrp)}</div>}
        </div>)}
        <hr />
        {Number(bill.discount) > 0 && <R k="Discount" v={'-' + rs(bill.discount)} />}
        <R k="Taxable" v={rs(bill.taxable)} />
        {Number(bill.igst) > 0 ? <R k="IGST 3%" v={rs(bill.igst)} /> : <><R k="CGST 1.5%" v={rs(bill.cgst)} /><R k="SGST 1.5%" v={rs(bill.sgst)} /></>}
        <R k="Round off" v={rs(bill.round_off)} />
        <R k="TOTAL" v={'₹' + rs(bill.total)} b />
        <div style={{ fontSize: 10 }}>{inWords(Number(bill.total))}</div>
        <hr />
        {pays.map((p) => <R key={p.id} k={payLabel(p)} v={rs(p.amount)} />)}
        {Number(bill.points_earned) > 0 && <div>Points earned: {bill.points_earned}</div>}
        {pays.filter((p) => p.method === 'cash' && Number(p.received) > Number(p.amount)).map((p) => <R key={'c' + p.id} k="Change" v={rs(Number(p.received) - Number(p.amount))} />)}
        {b.link && <><hr /><div className="c"><div style={{ display: 'inline-block' }} dangerouslySetInnerHTML={{ __html: qrSvg(b.link, 90) }} /><div style={{ fontSize: 9.5 }}>Scan to see this bill on your phone</div></div></>}
        <hr /><div className="c">Thank you! Visit again.</div><div className="c" style={{ fontSize: 9, color: '#555' }}>Ease Bill by Bazaarly</div>
      </div>
    </>
  )
}
