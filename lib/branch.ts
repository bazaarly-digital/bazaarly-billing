import { supabaseServer } from './supabase-server'

export type Branch = { branch_id: string; name: string; current: boolean }

// The branches this login can pick, the current one (null = "All branches"), and the shop's branch count.
export async function loadBranches() {
  const sb = supabaseServer()
  const [{ data: mine }, { data: canAll }, { data: shop }, { count }] = await Promise.all([
    sb.rpc('eb_my_branches'), sb.rpc('eb_all_branches'), sb.from('eb_shop').select('shop_name,branch_limit').maybeSingle(),
    sb.from('eb_branches').select('id', { count: 'exact', head: true }).eq('active', true)])
  const list = (mine ?? []) as Branch[]
  return { list, current: list.find((b) => b.current) ?? null, canAll: !!canAll, shopName: (shop?.shop_name as string) ?? 'Your shop',
           branchLimit: Number(shop?.branch_limit ?? 1), branchCount: count ?? list.length }
}
