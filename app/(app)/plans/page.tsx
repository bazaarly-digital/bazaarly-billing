import Link from 'next/link'
import { requireStaff } from '@/lib/staff'
import { supabaseServer } from '@/lib/supabase-server'
import { loadAccess, PLAN_LABEL, dateIN } from '@/lib/access'
import PlanPicker from './PlanPicker'

export const dynamic = 'force-dynamic'

// Plans and payment (decision 115). Every plan has every feature; they differ by logins and branches.
export default async function Plans() {
  const me = await requireStaff()
  const a = await loadAccess()
  const { data: pays } = me.role === 'owner'
    ? await supabaseServer().from('eb_payments').select('id,plan,period,extra_branches,amount_paise,receipt_no,period_start,period_end,paid_at,kind,method').eq('status', 'paid').order('paid_at', { ascending: false }).limit(24)
    : { data: [] }
  const inr = (p: number) => '₹' + (p / 100).toLocaleString('en-IN')
  return (
    <>
      <h1>Plans</h1>
      <p className="sub">{a && (a.plan === 'trial'
        ? `You are on the free trial${a.read_only ? `, which ended on ${dateIN(a.ends_at)}` : ` until ${dateIN(a.ends_at)}`}.`
        : `Your plan: ${PLAN_LABEL[a.plan]} (${a.period === 'year' ? 'yearly' : 'monthly'}${a.extra_branches ? `, ${a.extra_branches} extra branch${a.extra_branches > 1 ? 'es' : ''}` : ''}), ${a.read_only ? 'ended' : 'paid until'} ${dateIN(a.ends_at)}.${a.autopay ? ' Auto-pay is on.' : ''}`)}
        {a?.next_plan && ` ${PLAN_LABEL[a.next_plan as 'pro']} starts on ${dateIN(a.next_starts_at)}.`} Every plan has every feature. When a plan ends nothing is deleted: the shop becomes read-only until it is renewed.</p>
      {me.role === 'owner' ? <PlanPicker a={a!} /> : <div className="banner warn">Only the owner can choose or pay for the plan.</div>}
      {me.role === 'owner' && <div className="card" style={{ marginTop: 16 }}><b>Payments</b>
        <table className="t num" style={{ marginTop: 6 }}><thead><tr><th>Date</th><th>Receipt</th><th>Plan</th><th>Covers</th><th style={{ textAlign: 'right' }}>Amount</th><th></th></tr></thead><tbody>
          {(pays ?? []).map((p) => <tr key={p.id}><td>{dateIN(p.paid_at)}</td><td>{p.receipt_no}</td>
            <td>{PLAN_LABEL[p.plan as 'pro']} · {p.period === 'year' ? 'yearly' : 'monthly'}{p.extra_branches ? ` +${p.extra_branches}` : ''}{p.kind === 'autopay' ? ' (auto-pay)' : p.kind === 'manual' ? ' (paid to Bazaarly)' : ''}</td>
            <td>{dateIN(p.period_start)} – {dateIN(p.period_end)}</td><td style={{ textAlign: 'right' }}>{inr(p.amount_paise)}</td>
            <td><Link href={`/print/payment/${p.id}`} target="_blank">Receipt</Link></td></tr>)}
          {!pays?.length && <tr><td colSpan={6} style={{ color: 'var(--muted)' }}>No payments yet.</td></tr>}</tbody></table></div>}
    </>
  )
}
