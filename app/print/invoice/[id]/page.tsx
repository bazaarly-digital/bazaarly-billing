import { notFound } from 'next/navigation'
import { requireStaff } from '@/lib/staff'
import { loadBill } from '@/lib/bill-data'
import InvoiceDoc from '@/components/InvoiceDoc'
import PrintBar from '../../PrintBar'

export const dynamic = 'force-dynamic'
export default async function Invoice({ params }: { params: { id: string } }) {
  await requireStaff()
  const b = await loadBill(params.id)
  if (!b) notFound()
  return <><PrintBar /><InvoiceDoc d={b.doc} /></>
}
