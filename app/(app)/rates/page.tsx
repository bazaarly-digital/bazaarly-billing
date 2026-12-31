import { requireStaff } from '@/lib/staff'
import { loadRates } from '@/lib/rates'
import RatesForm from './RatesForm'

export const dynamic = 'force-dynamic'

export default async function RatesPage({ searchParams }: { searchParams: { e?: string } }) {
  const staff = await requireStaff()
  const data = await loadRates(8)
  return <RatesForm {...data} role={staff.role} noAccess={searchParams.e === 'no-access'} />
}
