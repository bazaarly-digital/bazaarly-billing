import { requireStaff } from '@/lib/staff'
import { loadRates } from '@/lib/rates'
import RatesForm from './RatesForm'
import { loadBranches } from '@/lib/branch'

export const dynamic = 'force-dynamic'

export default async function RatesPage({ searchParams }: { searchParams: { e?: string } }) {
  const staff = await requireStaff()
  const [data, br] = await Promise.all([loadRates(8), loadBranches()])
  return <RatesForm {...data} role={staff.role} noAccess={searchParams.e === 'no-access'} branchName={br.current?.name ?? null} multiBranch={br.branchCount > 1} />
}
