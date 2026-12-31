import { requireStaff } from '@/lib/staff'
import { supabaseServer } from '@/lib/supabase-server'
import SettingsForm from './SettingsForm'

export const dynamic = 'force-dynamic'

export default async function SettingsPage() {
  await requireStaff(['owner'])
  const sb = supabaseServer()
  const { data: shop } = await sb.from('eb_shop').select('*').eq('id', 1).single()
  const { data: fy } = await sb.rpc('eb_fy', { d: new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date()) })
  const { data: series } = await sb.from('eb_bill_series').select('next_no').eq('fy', fy).maybeSingle()
  return <SettingsForm shop={shop} fy={fy as string} nextNo={series?.next_no ?? 1} />
}
