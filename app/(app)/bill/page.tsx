import Link from 'next/link'
import { requireStaff } from '@/lib/staff'
import { supabaseServer } from '@/lib/supabase-server'
import BillScreen from './BillScreen'
import { oldGoldSetup } from '@/lib/oldgold'

export const dynamic = 'force-dynamic'

export default async function BillPage() {
  const staff = await requireStaff()
  const { data: shop } = await supabaseServer().from('eb_shop').select('shop_name,gstin,state_code,upi_id,cashier_discount_limit,points_per_100,point_value,points_min_redeem,tiers').eq('id', 1).single()
  if (!shop?.shop_name || !shop?.gstin || !shop?.state_code) {
    return <div className="banner warn">The shop name, GSTIN and state must be filled in before the first bill. {staff.role === 'owner' ? <Link href="/settings">Open Settings</Link> : 'Ask the owner to fill them in Settings.'}</div>
  }
  const og = await oldGoldSetup()
  return <BillScreen role={staff.role} og={og} shop={{ name: shop.shop_name, upi: shop.upi_id, state: shop.state_code, cashierLimit: Number(shop.cashier_discount_limit),
    pointsOn: Number(shop.points_per_100) > 0, pointValue: Number(shop.point_value), pointsMin: Number(shop.points_min_redeem), tiers: shop.tiers ?? [] }} />
}
