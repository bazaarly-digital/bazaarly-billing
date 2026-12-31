import Link from 'next/link'
import { requireStaff } from '@/lib/staff'
import { supabaseServer } from '@/lib/supabase-server'
import PlansEditor from './PlansEditor'

export const dynamic = 'force-dynamic'
export default async function Plans() {
  await requireStaff(['owner'])
  const { data } = await supabaseServer().from('eb_scheme_plans').select('*').order('created_at')
  return <div style={{ maxWidth: 1000 }}><p style={{ marginBottom: 6 }}><Link href="/schemes">← Schemes</Link></p><h1>Scheme plans</h1>
    <p className="sub">Changing a plan affects only customers who join after the change. Running schemes keep the terms they joined on.</p><PlansEditor plans={data ?? []} /></div>
}
