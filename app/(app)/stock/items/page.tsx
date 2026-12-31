import { requireStaff } from '@/lib/staff'
import { supabaseServer } from '@/lib/supabase-server'
import { toNum, ITEM_NUMS, type Item } from '@/lib/stock'
import type { Purity } from '@/lib/rates'
import ItemsEditor from './ItemsEditor'

export const dynamic = 'force-dynamic'

export default async function ItemsPage() {
  const staff = await requireStaff()
  const sb = supabaseServer()
  const [{ data: items }, { data: purities }, { data: counts }] = await Promise.all([
    sb.from('eb_items').select('*').order('name'),
    sb.from('eb_purities').select('*').eq('active', true).order('sort'),
    sb.from('eb_pieces').select('item_id').eq('status', 'in_stock'),
  ])
  const inStock: Record<string, number> = {}
  for (const c of counts ?? []) inStock[c.item_id] = (inStock[c.item_id] ?? 0) + 1
  return <ItemsEditor items={(items ?? []).map((i) => toNum(i, ITEM_NUMS)) as Item[]} purities={(purities ?? []) as Purity[]} inStock={inStock} canEdit={staff.role !== 'cashier'} />
}
