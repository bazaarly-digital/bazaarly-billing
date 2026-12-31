import Link from 'next/link'
import { requireStaff } from '@/lib/staff'
import { oldGoldSetup } from '@/lib/oldgold'
import NewOldGold from './NewOldGold'
import { loadBranches } from '@/lib/branch'
import NeedBranch from '@/components/NeedBranch'

export const dynamic = 'force-dynamic'
export default async function Page({ searchParams }: { searchParams: { phone?: string } }) {
  const staff = await requireStaff()
  if (!(await loadBranches()).current) return <NeedBranch what="take old gold" />
  const s = await oldGoldSetup()
  return <div style={{ maxWidth: 1100 }}><p style={{ marginBottom: 6 }}><Link href="/old-gold">← Old gold</Link></p><h1>Take old gold / silver</h1>
    <p className="sub">Fine weight = net weight × touch %. Value = fine weight × today&apos;s pure rate, less any deduction, rounded down. The voucher is then used on a bill.</p>
    <NewOldGold purities={s.purities} deduction={s.deduction} phone={(searchParams.phone ?? '').replace(/\D/g, '').slice(0, 10)} canRaise={staff.role !== 'cashier'} /></div>
}
