import { redirect } from 'next/navigation'
import { requireStaff } from '@/lib/staff'
import { loadAccess } from '@/lib/access'
import { TERMS_DATE, TERMS_VERSION } from '@/lib/legal'
import AgreeForm from './AgreeForm'

export const dynamic = 'force-dynamic'

// One-time screen: the owner of an existing shop agrees to the current terms (decision 122)
export default async function Agree() {
  const me = await requireStaff(['owner'])
  const a = await loadAccess()
  if (a?.terms_ok) redirect('/rates')
  return <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 16 }}>
    <div className="card" style={{ width: 560, maxWidth: '100%' }}>
      <h1>Please read and agree</h1>
      <p className="sub">Hello {me.name}. Ease Bill now has Terms of Service, a Privacy Policy and a Refund Policy (version of {TERMS_DATE}). In short:</p>
      <ul style={{ lineHeight: 1.7, fontSize: 14.5 }}>
        <li>Your shop&apos;s data belongs to your shop. Bazaarly stores it only to run Ease Bill and never sells it.</li>
        <li>Bazaarly opens your shop only when you turn on <b>Let Bazaarly help</b>, for 24 hours.</li>
        <li>Paid time is not refunded, but you can turn off auto-pay any time.</li>
        <li>If your plan ends and is not renewed, the shop is read-only for 6 months; after an SMS warning, its data may then be deleted.</li>
      </ul>
      <AgreeForm version={TERMS_VERSION} />
    </div>
  </div>
}
