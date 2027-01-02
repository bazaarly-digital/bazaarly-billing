import { requireStaff } from '@/lib/staff'
import { supabaseServer } from '@/lib/supabase-server'
import { loadBranches } from '@/lib/branch'
import SettingsForm from './SettingsForm'
import BranchesEditor from './BranchesEditor'
import HelpCard from './HelpCard'

export const dynamic = 'force-dynamic'

export default async function SettingsPage() {
  await requireStaff(['owner'])
  const sb = supabaseServer()
  const [{ data: shop }, br, { data: branches }] = await Promise.all([
    sb.from('eb_shop').select('*').single(), loadBranches(), sb.from('eb_branches').select('*').order('created_at')])
  const { data: fy } = await sb.rpc('eb_fy', { d: new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date()) })
  const current = br.current ? (branches ?? []).find((b) => b.id === br.current!.branch_id) : null
  // Bill numbers belong to a branch: only shown when one is picked in the top bar
  const { data: series } = current ? await sb.from('eb_bill_series').select('next_no').eq('fy', fy).eq('branch_id', current.id).maybeSingle() : { data: null }
  return <>
    <SettingsForm shop={shop} fy={fy as string} nextNo={current ? series?.next_no ?? 1 : null} branch={current} multiBranch={br.branchCount > 1} />
    <BranchesEditor branches={branches ?? []} limit={br.branchLimit} shopPrefix={shop?.bill_prefix ?? 'GST'} />
    <HelpCard until={shop?.help_until && new Date(shop.help_until) > new Date() ? shop.help_until : null} canEdit={!!shop?.help_can_edit} />
  </>
}
