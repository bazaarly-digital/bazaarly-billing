import Link from 'next/link'
import { requireStaff, ROLE_LABEL } from '@/lib/staff'
import { loadRates } from '@/lib/rates'
import { inr } from '@/lib/format'
import Tabs from '@/components/Tabs'
import SignOut from '@/components/SignOut'
import ShopSwitch from '@/components/ShopSwitch'
import { supabaseServer } from '@/lib/supabase-server'

export const dynamic = 'force-dynamic'

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const staff = await requireStaff()
  const [{ purities, todayRates }, { data: shops }] = await Promise.all([loadRates(0), supabaseServer().rpc('eb_my_shops')])
  const shown = purities.filter((p) => p.is_base || p.code === '22K')
  return (
    <>
      <header className="top">
        <Link href="/rates" className="logo"><i>e</i>Ease Bill</Link>
        <ShopSwitch shops={shops ?? []} />
        <div className="chips num">
          {shown.map((p) => {
            const r = todayRates.find((x) => x.purity_id === p.id)
            return <Link key={p.id} href="/rates" className="chip">{p.metal === 'silver' ? `Silver ${p.code}` : p.code} <b>{r ? inr(r.rate_per_g) : 'not set'}</b></Link>
          })}
        </div>
        <div className="user"><div className="av">{staff.name.charAt(0).toUpperCase()}</div>{staff.name} · {ROLE_LABEL[staff.role]}<SignOut /></div>
      </header>
      <Tabs role={staff.role} />
      <main className="page">{children}</main>
    </>
  )
}
