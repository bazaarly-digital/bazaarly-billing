import { supabaseServer } from './supabase-server'
export async function oldGoldSetup() {
  const sb = supabaseServer()
  const [{ data: purities }, { data: shop }] = await Promise.all([
    sb.from('eb_purities').select('code,label,metal,fineness_pct').eq('active', true).order('sort'),
    sb.from('eb_shop').select('og_deduction_pct').eq('id', 1).single()])
  return { purities: (purities ?? []) as any[], deduction: Number(shop?.og_deduction_pct ?? 0) }
}
