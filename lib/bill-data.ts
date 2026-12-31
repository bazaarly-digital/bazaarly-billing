import { supabaseServer } from './supabase-server'
import type { DocData } from '@/components/InvoiceDoc'
import { qrSvg, baseUrl } from './qr'
import { withBranch } from './shop'

export async function loadBill(id: string) {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null
  const sb = supabaseServer()
  const { data: bill } = await sb.from('eb_bills').select('*').eq('id', id).maybeSingle()
  if (!bill) return null
  const [{ data: lines }, { data: pays }, { data: shopRow }, { data: branch }] = await Promise.all([
    sb.from('eb_bill_lines').select('*').eq('bill_id', id).order('line_no'),
    sb.from('eb_bill_payments').select('*, eb_old_gold(voucher_no, eb_old_gold_lines(net_g,fine_g,purity,touch_pct)), eb_schemes(scheme_no)').eq('bill_id', id).order('id'),
    sb.from('eb_shop').select('*').single(), sb.from('eb_branches').select('*').eq('id', bill.branch_id).maybeSingle()])
  const shop = withBranch(shopRow, branch)
  const doc: DocData = {
    kind: 'invoice', shop, no: bill.bill_no, date: bill.created_at, by: bill.created_by_name, deleted: bill.status === 'deleted' ? bill.delete_reason : null,
    customer: { name: bill.customer_name, phone: bill.customer_phone, address: bill.customer_address, gstin: bill.customer_gstin, pan: bill.customer_pan, state_code: bill.customer_state_code },
    lines: lines ?? [], payments: (pays ?? []).map((p: any) => ({ ...p, amount: Number(p.amount), voucher_no: p.eb_old_gold?.voucher_no, og_lines: p.eb_old_gold?.eb_old_gold_lines, scheme_no: p.eb_schemes?.scheme_no })),
    t: { ...bill, value: (lines ?? []).reduce((a, l) => a + Number(l.line_value), 0), rates: bill.rates },
  }
  const link = shop?.bill_link_on && !bill.share_off && bill.share_token ? `${baseUrl()}/b/${bill.share_token}` : null
  if (link) doc.qr = qrSvg(link, 64)
  return { bill, lines: lines ?? [], pays: pays ?? [], shop, doc, link }
}
