import { requireStaff } from '@/lib/staff'
import { loadAccess, PLAN_LABEL, dateIN } from '@/lib/access'

export const dynamic = 'force-dynamic'

// Plans and prices (decision G, product plan). Online payment comes in S3.
// Which features go in which plan is still to be decided with the CEO (S3); only the price and branches are decided.
const PLANS = [
  { id: 'starter', name: 'Starter', price: 499, points: ['1 branch'] },
  { id: 'standard', name: 'Standard', price: 699, points: ['1 branch'] },
  { id: 'pro', name: 'Pro', price: 1499, points: ['2 branches with stock transfers', 'More branches as an add-on'] },
]

export default async function Plans() {
  await requireStaff()
  const a = await loadAccess()
  return (
    <>
      <h1>Plans</h1>
      <p className="sub">{a ? (a.plan === 'trial' ? `You are on the free trial${a.read_only ? `, which ended on ${dateIN(a.ends_at)}` : ` until ${dateIN(a.ends_at)}`}.` : `Your plan: ${PLAN_LABEL[a.plan]}${a.ends_at ? `, paid until ${dateIN(a.ends_at)}` : ''}.`) : ''} Prices are per month, plus 18% GST. Your data is never deleted when a plan ends: the shop becomes read-only, and you can still see and download everything.</p>
      <div className="grid3" style={{ alignItems: 'stretch' }}>
        {PLANS.map((p) => <div key={p.id} className="card" style={p.id === 'pro' ? { borderColor: 'var(--gold)', borderWidth: 2 } : {}}>
          <b style={{ fontSize: 17 }}>{p.name}</b>{a?.plan === p.id && <span className="tag" style={{ marginLeft: 8 }}>Your plan</span>}
          <div className="num" style={{ fontSize: 28, fontWeight: 700, margin: '8px 0' }}>₹{p.price.toLocaleString('en-IN')}<span style={{ fontSize: 14, fontWeight: 400, color: 'var(--muted)' }}> / month + GST</span></div>
          <ul style={{ paddingLeft: 18, lineHeight: 1.8, fontSize: 14 }}>{p.points.map((x) => <li key={x}>{x}</li>)}</ul>
        </div>)}
      </div>
      <div className="banner warn" style={{ marginTop: 16 }}>Online payment (UPI auto-pay or card) is coming soon. Until then, Bazaarly can switch your plan on after payment.</div>
    </>
  )
}
