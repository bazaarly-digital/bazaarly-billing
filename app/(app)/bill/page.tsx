import Link from 'next/link'
import { requireStaff } from '@/lib/staff'
import { supabaseServer } from '@/lib/supabase-server'
import BillScreen from './BillScreen'
import { oldGoldSetup } from '@/lib/oldgold'
import { loadBranches } from '@/lib/branch'
import { withBranch } from '@/lib/shop'
import NeedBranch from '@/components/NeedBranch'
import { loadAccess } from '@/lib/access'

export const dynamic = 'force-dynamic'

export default async function BillPage() {
  const staff = await requireStaff()
  const [br, access] = await Promise.all([loadBranches(), loadAccess()])
  if (access?.read_only) return <><h1>Bill</h1><p className="sub">New bills are paused until {staff.role === 'owner' ? <Link href="/plans">a plan is chosen</Link> : 'the owner chooses a plan'}. Past bills are in <Link href="/bills">Bills</Link>.</p></>
  if (!br.current) return <NeedBranch what="make bills" />
  const sb = supabaseServer()
  const [{ data: shopRow }, { data: branch }] = await Promise.all([sb.from('eb_shop').select('shop_name,gstin,state_code,state_name,address,phone,bill_prefix,upi_id,cashier_discount_limit,points_per_100,point_value,points_min_redeem,tiers').single(),
    sb.from('eb_branches').select('*').eq('id', br.current.branch_id).maybeSingle()])
  const shop = withBranch(shopRow, branch)
  if (!shop?.shop_name || !shop?.gstin || !shop?.state_code) {
    return <div className="banner warn">The shop name, GSTIN and state must be filled in before the first bill. {staff.role === 'owner' ? <Link href="/settings">Open Settings</Link> : 'Ask the owner to fill them in Settings.'}</div>
  }
  const og = await oldGoldSetup()
  return <BillScreen role={staff.role} og={og} shop={{ name: shop.shop_name, upi: shop.upi_id, state: shop.state_code, cashierLimit: Number(shop.cashier_discount_limit),
    pointsOn: Number(shop.points_per_100) > 0, pointValue: Number(shop.point_value), pointsMin: Number(shop.points_min_redeem), tiers: shop.tiers ?? [] }} />
}
