import Link from 'next/link'
import { requireStaff, ROLE_LABEL } from '@/lib/staff'
import { loadRates } from '@/lib/rates'
import { inr } from '@/lib/format'
import Tabs from '@/components/Tabs'
import SignOut from '@/components/SignOut'
import BranchSwitch from '@/components/BranchSwitch'
import { loadBranches } from '@/lib/branch'
import { loadAccess } from '@/lib/access'
import PlanBanner from '@/components/PlanBanner'
import HelpBanner from '@/components/HelpBanner'
import { redirect } from 'next/navigation'

export const dynamic = 'force-dynamic'

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const staff = await requireStaff()
  const [{ purities, todayRates }, br, access] = await Promise.all([loadRates(0), loadBranches(), loadAccess()])
  // the owner agrees to the current terms once (decision 122); staff are never blocked
  if (staff.role === 'owner' && access && !access.terms_ok) redirect('/agree')
  const shown = purities.filter((p) => p.is_base || p.code === '22K')
  return (
    <>
      <header className="top">
        <Link href="/rates" className="logo"><i>e</i>Ease Bill</Link>
        <BranchSwitch shopName={br.shopName} list={br.list} current={br.current} canAll={br.canAll} branchCount={br.branchCount} />
        <div className="chips num">
          {shown.map((p) => {
            const r = todayRates.find((x) => x.purity_id === p.id)
            return <Link key={p.id} href="/rates" className="chip">{p.metal === 'silver' ? `Silver ${p.code}` : p.code} <b>{r ? inr(r.rate_per_g) : 'not set'}</b></Link>
          })}
        </div>
        <div className="user"><div className="av">{staff.name.charAt(0).toUpperCase()}</div>{staff.name} · {ROLE_LABEL[staff.role]}<SignOut /></div>
      </header>
      <Tabs role={staff.role} />
      <HelpBanner a={access} owner={staff.role === 'owner'} />
      <PlanBanner a={access} owner={staff.role === 'owner'} />
      <main className="page">{children}</main>
    </>
  )
}
