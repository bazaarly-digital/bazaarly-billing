import { supabaseServer } from './supabase-server'
import { withBranch } from './shop'
export async function loadVoucher(id: string) {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null
  const sb = supabaseServer()
  const { data: v } = await sb.from('eb_old_gold').select('*, eb_customers(id,name,phone,address)').eq('id', id).maybeSingle()
  if (!v) return null
  const [{ data: lines }, { data: payouts }, { data: uses }, { data: shopRow }, { data: branch }] = await Promise.all([
    sb.from('eb_old_gold_lines').select('*').eq('voucher_id', id).order('line_no'),
    sb.from('eb_old_gold_payouts').select('*').eq('voucher_id', id).order('at'),
    sb.from('eb_bill_payments').select('amount, eb_bills(id,bill_no,created_at,status)').eq('voucher_id', id),
    sb.from('eb_shop').select('*').single(), v.branch_id ? sb.from('eb_branches').select('*').eq('id', v.branch_id).maybeSingle() : Promise.resolve({ data: null })])
  const shop = withBranch(shopRow, branch)
  return { v, lines: lines ?? [], payouts: payouts ?? [], uses: (uses ?? []) as any[], shop }
}
