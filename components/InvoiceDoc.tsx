import { rs, inWords, stateName } from '@/lib/money'

const CREDIT = ['old_gold', 'scheme', 'points']
export function payLabel(p: DocData['payments'][number]) {
  if (p.method === 'old_gold') return `Old gold voucher ${p.voucher_no ?? ''}`
  if (p.method === 'scheme') return `Scheme ${p.scheme_no ?? ''}`
  if (p.method === 'points') return `${p.points} loyalty points`
  if (p.method === 'dues') return 'Balance due (to pay later)'
  return p.method.toUpperCase()
}

export type DocData = {
  kind: 'invoice' | 'estimate'
  shop: { shop_name: string; address?: string | null; phone?: string | null; gstin?: string | null; pan?: string | null; state_code?: string | null; terms?: string | null; upi_id?: string | null }
  no?: string; date: string; by?: string | null; deleted?: string | null
  customer: { name?: string | null; phone?: string | null; address?: string | null; gstin?: string | null; pan?: string | null; state_code?: string | null }
  qr?: string
  lines: any[]; t: any; payments: { method: string; amount: number; received?: number | null; ref?: string | null; voucher_no?: string; og_lines?: any[]; scheme_no?: string; points?: number | null }[]
}

const g = (n: any) => (n == null ? '—' : Number(n).toFixed(3))
const mask = (p?: string | null) => (p && p.length === 10 ? `${p.slice(0, 2)}•••••${p.slice(7)}` : p || '—')

// A4 tax invoice (also used for estimates, which carry no number)
export default function InvoiceDoc({ d }: { d: DocData }) {
  const T = d.t; const st = d.customer.state_code || d.shop.state_code
  const nets = d.lines.reduce((a, l) => a + Number(l.net_g || 0), 0), gross = d.lines.reduce((a, l) => a + Number(l.gross_g || 0), 0)
  return (
    <div className="page">
      <style>{`
        @page { size: A4; margin: 10mm } body { margin: 0; background: #e9e4dc; font-family: Inter, Arial, sans-serif; color: #1d2a2b }
        .page { width: 190mm; min-height: 270mm; margin: 10mm auto; background: #fff; padding: 9mm 10mm; font-size: 10.5px; position: relative; box-sizing: border-box }
        .num { font-variant-numeric: tabular-nums } .head { display: flex; gap: 14px; align-items: center; padding-bottom: 12px; border-bottom: 3px solid #0e5e63 }
        .head h1 { font-size: 21px; margin: 0 } .head p { color: #5f6b6b; margin: 3px 0 0; line-height: 1.5 }
        .ti { margin-left: auto; text-align: right } .ti b { display: inline-block; background: #0e5e63; color: #fff; padding: 5px 12px; border-radius: 6px; font-size: 12.5px; letter-spacing: 1px }
        .ti b.est { background: #b8860b } .ti div { margin-top: 5px; color: #5f6b6b }
        .meta { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin: 14px 0 }
        .box { background: #fbf7f1; border-radius: 8px; padding: 9px 12px; line-height: 1.7 } .box h4 { font-size: 9.5px; letter-spacing: 1px; color: #0e5e63; margin: 0 0 2px }
        .box span { color: #5f6b6b; display: inline-block; width: 92px }
        table.l { width: 100%; border-collapse: collapse } table.l th { background: #0e5e63; color: #fff; font-weight: 600; font-size: 9.5px; padding: 7px 4px; text-align: right }
        table.l th:nth-child(-n+2), table.l td:nth-child(-n+2) { text-align: left } table.l td { padding: 7px 4px; border-bottom: 1px solid #eee3d3; text-align: right; vertical-align: top }
        table.l td small { color: #5f6b6b; display: block; margin-top: 1px } table.l tr.t td { font-weight: 700; border-bottom: 2px solid #0e5e63; background: #fbf7f1 }
        .bottom { display: grid; grid-template-columns: 1fr 72mm; gap: 14px; margin-top: 12px }
        table.s { width: 100%; border-collapse: collapse } table.s td { padding: 3px 0; text-align: right } table.s td:first-child { text-align: left; color: #5f6b6b }
        table.s tr.g td { border-top: 1px solid #ddd; padding-top: 7px } table.s tr.n td { font-size: 14px; font-weight: 700; color: #fff; background: #0e5e63; padding: 8px 9px }
        .words { margin-top: 10px; padding: 8px 12px; border: 1px dashed #b8860b; border-radius: 8px; background: #fffaf0 }
        .terms { margin-top: 14px; color: #5f6b6b; line-height: 1.55; font-size: 9.5px; white-space: pre-line }
        .sign { display: flex; justify-content: space-between; margin-top: 40px } .sign div { width: 200px; border-top: 1px solid #999; padding-top: 5px; text-align: center; color: #5f6b6b }
        .foot { position: absolute; bottom: 8mm; left: 10mm; right: 10mm; display: flex; justify-content: space-between; color: #9aa; font-size: 8.5px }
        .void { position: absolute; top: 90mm; left: 0; right: 0; text-align: center; font-size: 70px; font-weight: 800; color: rgba(107,18,48,.15); transform: rotate(-18deg) }
        .bar { width: 190mm; max-width: 100%; margin: 10px auto 0; display: flex; gap: 10px } .bar button { padding: 8px 16px; font-weight: 700 }
        @media print { body { background: #fff } .page { margin: 0; width: auto; min-height: auto; padding: 0 } .bar { display: none } .foot { position: static; margin-top: 20px } }
      `}</style>
      {d.deleted && <div className="void">DELETED</div>}
      <div className="head">
        <div><h1>{d.shop.shop_name}</h1><p>{d.shop.address}{d.shop.phone && ` · Ph ${d.shop.phone}`}<br />{d.shop.gstin && `GSTIN ${d.shop.gstin}`}{d.shop.pan && ` · PAN ${d.shop.pan}`}</p></div>
        <div className="ti">{d.kind === 'invoice' ? <><b>TAX INVOICE</b><div>Original for buyer</div></> : <><b className="est">ESTIMATE</b><div>Not a tax invoice</div></>}</div>
      </div>
      <div className="meta num">
        <div className="box"><h4>BILL TO</h4><span>Name</span>{d.customer.name || 'Cash sale'}<br /><span>Phone</span>{(d.customer as any).maskedPhone ?? mask(d.customer.phone)}<br />
          {d.customer.address && <><span>Address</span>{d.customer.address}<br /></>}<span>State</span>{stateName(st)} ({st})<br />
          {d.customer.gstin && <><span>GSTIN</span>{d.customer.gstin}<br /></>}{d.customer.pan && <><span>PAN</span>{d.customer.pan}</>}</div>
        <div className="box"><h4>{d.kind === 'invoice' ? 'INVOICE' : 'ESTIMATE'}</h4>{d.no && <><span>Invoice no.</span><b>{d.no}</b><br /></>}
          <span>Date</span>{new Date(d.date).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })}<br />
          <span>Place of supply</span>{stateName(st)} ({st})<br />{d.by && <><span>Billed by</span>{d.by}<br /></>}
          {Object.keys(d.t.rates ?? {}).length > 0 && <><span>Rate / g</span>{Object.entries(d.t.rates).map(([k, v]) => `${k} ₹${rs(v as number, 0)}`).join(' · ')}</>}</div>
      </div>
      <table className="l num"><thead><tr><th>#</th><th>Item</th><th>Purity</th><th>HUID</th><th>Gross g</th><th>Net g</th><th>VA</th><th>Rate/g</th><th>Making</th><th>Stones</th><th>Amount ₹</th></tr></thead>
        <tbody>{d.lines.map((l, i) => (
          <tr key={i}><td>{i + 1}</td><td><b>{l.item_name}</b><small>Tag {l.tag}{l.hsn && ` · HSN ${l.hsn}`}</small></td>
            {l.pricing === 'mrp' ? <><td>—</td><td>{l.huid || '—'}</td><td>{l.gross_g ? g(l.gross_g) : '—'}</td><td>—</td><td>—</td><td>MRP {rs(l.mrp)}</td><td>—</td><td>—</td></>
              : <><td>{l.purity_code}</td><td>{l.huid || '—'}</td><td>{g(l.gross_g)}</td><td>{g(l.net_g)}</td><td>{Number(l.va_pct)}%<small>{g(l.va_g)} g</small></td><td>{rs(l.rate_per_g, 0)}</td>
                <td>{Number(l.making_value) ? rs(l.making_value) : '—'}{Number(l.making_value) > 0 && <small>{l.making_type === 'per_g' ? `₹${Number(l.making_input)}/g` : l.making_type === 'pct' ? `${Number(l.making_input)}%` : 'per piece'}</small>}</td>
                <td>{Number(l.stone_value) ? rs(l.stone_value) : '—'}{Number(l.stone_g) > 0 && <small>{g(l.stone_g)} g</small>}</td></>}
            <td>{rs(l.line_value)}</td></tr>))}
          <tr className="t"><td></td><td>Total · {d.lines.length} piece{d.lines.length === 1 ? '' : 's'}</td><td></td><td></td><td>{g(gross)}</td><td>{g(nets)}</td><td></td><td></td><td>{Number(T.making_value) ? rs(T.making_value) : ''}</td><td>{Number(T.stone_value) ? rs(T.stone_value) : ''}</td><td>{rs(T.value ?? Number(T.taxable) + Number(T.discount))}</td></tr>
        </tbody></table>
      <div className="bottom num">
        <div>
          {d.payments.length > 0 && <div className="box"><h4>PAYMENT</h4>{d.payments.map((p, i) => <div key={i}>{payLabel(p)} ₹{rs(p.amount)}{p.ref ? ` (ref ${p.ref})` : ''}{p.method === 'cash' && p.received && Number(p.received) > Number(p.amount) ? ` · received ₹${rs(p.received)}, change ₹${rs(Number(p.received) - Number(p.amount))}` : ''}
            {p.og_lines && p.og_lines.length > 0 && <div style={{ color: '#5f6b6b', fontSize: 9.5 }}>Old gold taken: {p.og_lines.map((l: any) => `${Number(l.net_g).toFixed(3)} g${l.purity ? ' ' + l.purity : ''}, touch ${Number(l.touch_pct)}% → ${Number(l.fine_g).toFixed(3)} g fine`).join('; ')}</div>}</div>)}</div>}
          <div className="words"><b>Amount in words:</b> {inWords(Number(T.total))}</div>
        </div>
        <table className="s"><tbody>
          {Number(T.discount) > 0 && <tr><td>Less discount</td><td>−{rs(T.discount)}</td></tr>}
          <tr><td>Taxable amount</td><td>{rs(T.taxable)}</td></tr>
          {T.inter_state || Number(T.igst) > 0 ? <tr><td>IGST 3%</td><td>{rs(T.igst)}</td></tr> : <><tr><td>CGST 1.5%</td><td>{rs(T.cgst)}</td></tr><tr><td>SGST 1.5%</td><td>{rs(T.sgst)}</td></tr></>}
          <tr><td>Round off</td><td>{Number(T.round_off) < 0 ? '−' : ''}{rs(Math.abs(Number(T.round_off)))}</td></tr>
          <tr className="n"><td style={{ color: '#fff' }}>{d.kind === 'invoice' ? 'Invoice total' : 'Estimated total'}</td><td>₹{rs(T.total)}</td></tr>
          {d.payments.filter((p) => CREDIT.includes(p.method)).map((p, i) => <tr key={i}><td>Less {p.method === 'old_gold' ? 'old gold' : p.method === 'scheme' ? 'scheme ' + (p.scheme_no ?? '') : 'points'}</td><td>−{rs(p.amount)}</td></tr>)}
          {d.payments.filter((p) => p.method === 'dues').map((p, i) => <tr key={'d' + i}><td>Balance due</td><td>{rs(p.amount)}</td></tr>)}
          {d.payments.some((p) => CREDIT.includes(p.method) || p.method === 'dues') && <tr className="g"><td><b style={{ color: '#1d2a2b' }}>Paid now</b></td><td><b>₹{rs(d.payments.filter((p) => ['cash', 'upi', 'card'].includes(p.method)).reduce((a, p) => a + Number(p.amount), 0))}</b></td></tr>}
        </tbody></table>
      </div>
      {d.kind === 'estimate' && <p style={{ marginTop: 12, color: '#8a6200' }}>This estimate uses today&apos;s rate and may change with the rate on the day of purchase.</p>}
      {d.shop.terms && <div className="terms"><b style={{ color: '#1d2a2b' }}>Terms</b>{'\n'}{d.shop.terms}</div>}
      {d.qr && <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 14, color: '#5f6b6b', fontSize: 9.5 }}><div dangerouslySetInnerHTML={{ __html: d.qr }} /><div>Scan to see this bill on your phone.</div></div>}
      <div className="sign"><div>Customer&apos;s signature</div><div>For {d.shop.shop_name}<br />Authorised signatory</div></div>
      <div className="foot"><span>Made with Ease Bill · by Bazaarly Digital Technology</span><span>Page 1 of 1</span></div>
    </div>
  )
}
