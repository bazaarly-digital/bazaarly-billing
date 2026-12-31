import Link from 'next/link'
import { requireStaff } from '@/lib/staff'
import CustomerForm from '../CustomerForm'
export default async function NewCustomer() {
  await requireStaff()
  return <div style={{ maxWidth: 760 }}><p style={{ marginBottom: 6 }}><Link href="/customers">← Customers</Link></p><h1>New customer</h1><p className="sub">Only the mobile and name are needed.</p><CustomerForm /></div>
}
