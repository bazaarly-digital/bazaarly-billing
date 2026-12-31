import { supabaseServer } from './supabase-server'

export type Col = { key: string; label: string; num?: boolean; dp?: number }
export type Report = { title: string; note?: string; cols: Col[]; rows: Record<string, any>[]; total?: Record<string, any>; extra?: { title: string; cols: Col[]; rows: Record<string, any>[] }[] }
export const REPORTS = [['daily', 'Day-wise sales'], ['monthly', 'Month-wise sales'], ['gst', 'GST summary'], ['items', 'Item-wise sales'], ['stock', 'Stock in hand']] as const
export type Kind = (typeof REPORTS)[number][0]

const PAY = ['cash', 'upi', 'card', 'old_gold', 'scheme', 'points', 'dues']
const PAY_COLS: Col[] = [{ key: 'cash', label: 'Cash', num: true }, { key: 'upi', label: 'UPI', num: true }, { key: 'card', label: 'Card', num: true },
  { key: 'old_gold', label: 'Old gold', num: true }, { key: 'scheme', label: 'Scheme', num: true }, { key: 'points', label: 'Points', num: true }, { key: 'dues', label: 'Dues', num: true }]
const r2 = (n: number) => Math.round(n * 100) / 100
function sumRows(rows: Record<string, any>[], cols: Col[], label: string) {
  const t: Record<string, any> = { [cols[0].key]: label }
  for (const c of cols.slice(1)) if (c.num) t[c.key] = r2(rows.reduce((a, r) => a + Number(r[c.key] || 0), 0))
  return t
}

async function bills(from: string, to: string) {
  const { data } = await supabaseServer().from('eb_bills').select('id,bill_no,seq,bill_date,status,taxable,cgst,sgst,igst,total,discount,customer_name,customer_gstin,customer_state_code,eb_bill_payments(method,amount),eb_bill_lines(net_g,pricing,purity_code)')
    .gte('bill_date', from).lte('bill_date', to).order('seq').limit(20000)
  return data ?? []
}

function salesBy(list: any[], keyOf: (b: any) => string, label: string): Report {
  const m = new Map<string, Record<string, any>>()
  for (const b of list) {
    const k = keyOf(b)
    const r = m.get(k) ?? { key: k, bills: 0, deleted: 0, gold_g: 0, taxable: 0, gst: 0, total: 0, ...Object.fromEntries(PAY.map((p) => [p, 0])) }
    if (b.status === 'deleted') { r.deleted++; m.set(k, r); continue }
    r.bills++; r.taxable += Number(b.taxable); r.gst += Number(b.cgst) + Number(b.sgst) + Number(b.igst); r.total += Number(b.total)
    r.gold_g += b.eb_bill_lines.filter((l: any) => l.pricing === 'weight').reduce((a: number, l: any) => a + Number(l.net_g), 0)
    for (const p of b.eb_bill_payments) r[p.method] += Number(p.amount)
    m.set(k, r)
  }
  const cols: Col[] = [{ key: 'key', label }, { key: 'bills', label: 'Bills', num: true, dp: 0 }, { key: 'deleted', label: 'Deleted', num: true, dp: 0 },
    { key: 'gold_g', label: 'Net g sold', num: true, dp: 3 }, { key: 'taxable', label: 'Taxable', num: true }, { key: 'gst', label: 'GST', num: true }, { key: 'total', label: 'Sales', num: true }, ...PAY_COLS]
  const rows = [...m.values()].sort((a, b) => a.key.localeCompare(b.key))
  return { title: '', cols, rows, total: sumRows(rows, cols, 'Total') }
}

export async function buildReport(kind: Kind, from: string, to: string): Promise<Report> {
  const sb = supabaseServer()
  if (kind === 'daily' || kind === 'monthly') {
    const r = salesBy(await bills(from, to), kind === 'daily' ? (b) => b.bill_date : (b) => b.bill_date.slice(0, 7), kind === 'daily' ? 'Date' : 'Month')
    return { ...r, title: kind === 'daily' ? 'Day-wise sales' : 'Month-wise sales', note: 'Deleted bills are counted but not added to sales.' }
  }
  if (kind === 'gst') {
    const { data } = await sb.from('eb_bill_lines').select('bill_id,hsn,gst_pct,net_g,taxable,eb_bills!inner(bill_no,seq,bill_date,status,taxable,cgst,sgst,igst,total,customer_name,customer_gstin,customer_state_code)')
      .gte('eb_bills.bill_date', from).lte('eb_bills.bill_date', to).eq('eb_bills.status', 'completed').order('bill_id').limit(50000)
    // Share each bill's GST across its lines by taxable value, so totals match the bills exactly
    const byBill = new Map<string, any[]>()
    for (const l of data ?? []) byBill.set(l.bill_id, [...(byBill.get(l.bill_id) ?? []), l])
    const m = new Map<string, Record<string, any>>()
    for (const lines of byBill.values()) {
      const b: any = lines[0].eb_bills; const tx = Number(b.taxable) || 1
      const left = { cgst: Number(b.cgst), sgst: Number(b.sgst), igst: Number(b.igst) }
      lines.forEach((l, i) => {
        const k = `${l.hsn || '—'}|${Number(l.gst_pct)}`
        const r = m.get(k) ?? { hsn: l.hsn || '—', rate: Number(l.gst_pct), pieces: 0, net_g: 0, taxable: 0, cgst: 0, sgst: 0, igst: 0 }
        const share = Number(l.taxable) / tx; const last = i === lines.length - 1
        for (const t of ['cgst', 'sgst', 'igst'] as const) { const v = last ? r2(left[t]) : r2(Number(b[t]) * share); left[t] -= v; r[t] += v }
        r.pieces++; r.net_g += Number(l.net_g || 0); r.taxable += Number(l.taxable)
        m.set(k, r)
      })
    }
    const cols: Col[] = [{ key: 'hsn', label: 'HSN' }, { key: 'rate', label: 'GST %', num: true }, { key: 'pieces', label: 'Pieces', num: true, dp: 0 }, { key: 'net_g', label: 'Net g', num: true, dp: 3 },
      { key: 'taxable', label: 'Taxable', num: true }, { key: 'cgst', label: 'CGST', num: true }, { key: 'sgst', label: 'SGST', num: true }, { key: 'igst', label: 'IGST', num: true }]
    const rows = [...m.values()].map((r) => ({ ...r, taxable: r2(r.taxable), cgst: r2(r.cgst), sgst: r2(r.sgst), igst: r2(r.igst) }))
    const total = sumRows(rows, cols, 'Total'); total.rate = ''
    const all = await bills(from, to)
    const b2b = all.filter((b) => b.status === 'completed' && b.customer_gstin).map((b) => ({ bill_no: b.bill_no, date: b.bill_date, gstin: b.customer_gstin, name: b.customer_name, taxable: Number(b.taxable), tax: r2(Number(b.cgst) + Number(b.sgst) + Number(b.igst)), total: Number(b.total) }))
    const b2c = all.filter((b) => b.status === 'completed' && !b.customer_gstin)
    const docs = all.length ? [{ from_no: all[0].bill_no, to_no: all[all.length - 1].bill_no, issued: all.length, deleted: all.filter((b) => b.status === 'deleted').length }] : []
    return { title: 'GST summary', note: 'HSN summary for the GST return. Tax is shared across each bill\'s lines by value, so the totals match the bills.', cols, rows, total, extra: [
      { title: `B2C (no buyer GSTIN): ${b2c.length} bills, taxable ₹${r2(b2c.reduce((a, b) => a + Number(b.taxable), 0)).toLocaleString('en-IN')}`, cols: [], rows: [] },
      { title: 'B2B bills (buyer has GSTIN)', cols: [{ key: 'bill_no', label: 'Bill' }, { key: 'date', label: 'Date' }, { key: 'gstin', label: 'GSTIN' }, { key: 'name', label: 'Buyer' }, { key: 'taxable', label: 'Taxable', num: true }, { key: 'tax', label: 'GST', num: true }, { key: 'total', label: 'Total', num: true }], rows: b2b },
      { title: 'Documents issued', cols: [{ key: 'from_no', label: 'From' }, { key: 'to_no', label: 'To' }, { key: 'issued', label: 'Total', num: true, dp: 0 }, { key: 'deleted', label: 'Deleted (cancelled)', num: true, dp: 0 }], rows: docs }] }
  }
  if (kind === 'items') {
    const { data } = await sb.from('eb_bill_lines').select('item_name,purity_code,gross_g,net_g,line_value,discount,taxable,eb_bills!inner(bill_date,status)')
      .gte('eb_bills.bill_date', from).lte('eb_bills.bill_date', to).eq('eb_bills.status', 'completed').limit(50000)
    const m = new Map<string, Record<string, any>>()
    for (const l of data ?? []) {
      const k = l.item_name
      const r = m.get(k) ?? { item: k, purity: l.purity_code ?? 'MRP', pieces: 0, gross_g: 0, net_g: 0, value: 0, discount: 0, taxable: 0 }
      r.pieces++; r.gross_g += Number(l.gross_g || 0); r.net_g += Number(l.net_g || 0); r.value += Number(l.line_value); r.discount += Number(l.discount); r.taxable += Number(l.taxable)
      m.set(k, r)
    }
    const cols: Col[] = [{ key: 'item', label: 'Item' }, { key: 'purity', label: 'Purity' }, { key: 'pieces', label: 'Pieces', num: true, dp: 0 }, { key: 'gross_g', label: 'Gross g', num: true, dp: 3 },
      { key: 'net_g', label: 'Net g', num: true, dp: 3 }, { key: 'value', label: 'Value', num: true }, { key: 'discount', label: 'Discount', num: true }, { key: 'taxable', label: 'Taxable', num: true }]
    const rows = [...m.values()].sort((a, b) => b.value - a.value)
    const total = sumRows(rows, cols, 'Total'); total.purity = ''
    return { title: 'Item-wise sales', note: 'Value is before GST. Cost and profit come when purchases are added (phase 2).', cols, rows, total }
  }
  // stock (as of now)
  const { data } = await sb.from('eb_pieces').select('gross_g,net_g,stone_g,mrp,eb_items!inner(name,pricing,eb_purities(code))').eq('status', 'in_stock').limit(50000)
  const m = new Map<string, Record<string, any>>(); const byP = new Map<string, Record<string, any>>()
  for (const p of data ?? []) {
    const it: any = p.eb_items; const pur = it.eb_purities?.code ?? 'MRP'
    const r = m.get(it.name) ?? { item: it.name, purity: pur, pieces: 0, gross_g: 0, stone_g: 0, net_g: 0, mrp: 0 }
    r.pieces++; r.gross_g += Number(p.gross_g); r.stone_g += Number(p.stone_g || 0); r.net_g += Number(p.net_g); r.mrp += Number(p.mrp || 0); m.set(it.name, r)
    const q = byP.get(pur) ?? { purity: pur, pieces: 0, gross_g: 0, net_g: 0, mrp: 0 }
    q.pieces++; q.gross_g += Number(p.gross_g); q.net_g += Number(p.net_g); q.mrp += Number(p.mrp || 0); byP.set(pur, q)
  }
  const cols: Col[] = [{ key: 'item', label: 'Item' }, { key: 'purity', label: 'Purity' }, { key: 'pieces', label: 'Pieces', num: true, dp: 0 }, { key: 'gross_g', label: 'Gross g', num: true, dp: 3 },
    { key: 'stone_g', label: 'Stone g', num: true, dp: 3 }, { key: 'net_g', label: 'Net g', num: true, dp: 3 }, { key: 'mrp', label: 'MRP value', num: true }]
  const rows = [...m.values()].sort((a, b) => a.purity.localeCompare(b.purity) || a.item.localeCompare(b.item))
  const total = sumRows(rows, cols, 'Total'); total.purity = ''
  const { data: og } = await sb.from('eb_old_gold').select('metal,created_at,eb_old_gold_lines(fine_g),value').neq('status', 'cancelled').gte('created_at', from + 'T00:00:00+05:30').lte('created_at', to + 'T23:59:59+05:30')
  const ogRows = ['gold', 'silver'].map((mt) => { const v = (og ?? []).filter((x: any) => x.metal === mt); return { metal: mt === 'gold' ? 'Gold' : 'Silver', vouchers: v.length, fine_g: v.reduce((a: number, x: any) => a + x.eb_old_gold_lines.reduce((b: number, l: any) => b + Number(l.fine_g), 0), 0), value: v.reduce((a: number, x: any) => a + Number(x.value), 0) } }).filter((x) => x.vouchers)
  return { title: 'Stock in hand', note: 'Pieces in stock right now. Old gold bought is for the dates chosen.', cols, rows, total, extra: [
    { title: 'By purity', cols: [{ key: 'purity', label: 'Purity' }, { key: 'pieces', label: 'Pieces', num: true, dp: 0 }, { key: 'gross_g', label: 'Gross g', num: true, dp: 3 }, { key: 'net_g', label: 'Net g', num: true, dp: 3 }, { key: 'mrp', label: 'MRP value', num: true }], rows: [...byP.values()] },
    { title: 'Old gold bought in these dates', cols: [{ key: 'metal', label: 'Metal' }, { key: 'vouchers', label: 'Vouchers', num: true, dp: 0 }, { key: 'fine_g', label: 'Fine g', num: true, dp: 3 }, { key: 'value', label: 'Value', num: true }], rows: ogRows }] }
}

export function toCsv(r: Report) {
  const esc = (v: any) => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s }
  const fmt = (c: Col, v: any) => (c.num && v !== '' && v != null ? Number(v).toFixed(c.dp ?? 2) : v)
  const block = (title: string, cols: Col[], rows: Record<string, any>[], total?: Record<string, any>) =>
    [title, cols.map((c) => esc(c.label)).join(','), ...rows.map((row) => cols.map((c) => esc(fmt(c, row[c.key]))).join(',')), ...(total ? [cols.map((c) => esc(fmt(c, total[c.key]))).join(',')] : [])].join('\r\n')
  return '\ufeff' + [block(r.title, r.cols, r.rows, r.total), ...(r.extra ?? []).map((e) => e.cols.length ? block(e.title, e.cols, e.rows) : esc(e.title))].join('\r\n\r\n')
}

// Quick date ranges in India time
export function ranges(today: string) {
  const d = (s: string) => new Date(s + 'T00:00:00Z')
  const iso = (x: Date) => x.toISOString().slice(0, 10)
  const t = d(today); const y = new Date(t); y.setUTCDate(t.getUTCDate() - 1)
  const w = new Date(t); w.setUTCDate(t.getUTCDate() - 6)
  const ms = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), 1)); const lms = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() - 1, 1)); const lme = new Date(ms); lme.setUTCDate(0)
  const fyStart = new Date(Date.UTC(t.getUTCMonth() >= 3 ? t.getUTCFullYear() : t.getUTCFullYear() - 1, 3, 1))
  return [['Today', today, today], ['Yesterday', iso(y), iso(y)], ['Last 7 days', iso(w), today], ['This month', iso(ms), today], ['Last month', iso(lms), iso(lme)], ['This financial year', iso(fyStart), today]] as [string, string, string][]
}
