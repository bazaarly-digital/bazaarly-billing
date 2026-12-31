import Link from 'next/link'
import { requireStaff } from '@/lib/staff'
import { supabaseServer } from '@/lib/supabase-server'
import JoinForm from './JoinForm'

export const dynamic = 'force-dynamic'
export default async function Join({ searchParams }: { searchParams: { phone?: string } }) {
  const staff = await requireStaff()
  const { data: plans } = await supabaseServer().from('eb_scheme_plans').select('*').eq('active', true).order('created_at')
  return <div style={{ maxWidth: 760 }}><p style={{ marginBottom: 6 }}><Link href="/schemes">← Schemes</Link></p><h1>Join a customer to a scheme</h1>
    <p className="sub">The first instalment is taken now.</p>
    {plans?.length ? <JoinForm plans={plans} phone={(searchParams.phone ?? '').replace(/\D/g, '').slice(0, 10)} />
      : <div className="banner warn">No plans yet. {staff.role === 'owner' ? <Link href="/schemes/plans">Add the shop&apos;s plans</Link> : 'Ask the owner to add the shop\'s plans.'}</div>}</div>
}
