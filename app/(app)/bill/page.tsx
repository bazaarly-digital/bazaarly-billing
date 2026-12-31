import Link from 'next/link'
import { requireStaff } from '@/lib/staff'
import { supabaseServer } from '@/lib/supabase-server'
import BillScreen from './BillScreen'

export const dynamic = 'force-dynamic'

export default async function BillPage() {
  const staff = await requireStaff()
  const { data: shop } = await supabaseServer().from('eb_shop').select('shop_name,gstin,state_code,upi_id,cashier_discount_limit').eq('id', 1).single()
  if (!shop?.shop_name || !shop?.gstin || !shop?.state_code) {
    return <div className="banner warn">The shop name, GSTIN and state must be filled in before the first bill. {staff.role === 'owner' ? <Link href="/settings">Open Settings</Link> : 'Ask the owner to fill them in Settings.'}</div>
  }
  return <BillScreen role={staff.role} shop={{ name: shop.shop_name, upi: shop.upi_id, state: shop.state_code, cashierLimit: Number(shop.cashier_discount_limit) }} />
}
