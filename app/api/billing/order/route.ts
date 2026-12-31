import { ownerShop, recordPayment } from '@/lib/billing'
import { supabaseService } from '@/lib/supabase-server'
import { rzp, rzpReady, planLabel } from '@/lib/razorpay'

export const dynamic = 'force-dynamic'

// Pay now: the database works out the amount (renewal, upgrade with credit, or next-period plan),
// then Razorpay makes an order for exactly that. The browser never sets the price.
export async function POST(req: Request) {
  const o = await ownerShop(); if (!o) return Response.json({ error: 'Only the owner can pay' }, { status: 403 })
  if (!rzpReady()) return Response.json({ error: 'Online payment is not switched on yet. Please contact Bazaarly.' }, { status: 503 })
  const b = await req.json().catch(() => ({}))
  const { data: q, error } = await o.sb.rpc('eb_quote_plan', { p_plan: b.plan, p_period: b.period, p_extra: Number(b.extra) || 0 })
  if (error) return Response.json({ error: error.message }, { status: 400 })
  const svc = supabaseService()
  if (q.amount_paise === 0) {   // the old plan's unused days cover it all
    const r = await recordPayment({ shop_id: o.shopId, kind: 'once', plan: q.plan, period: q.period, extra_branches: q.extra_branches, amount_paise: 0,
      credit_paise: q.credit_paise, rzp_payment_id: `credit-${crypto.randomUUID()}`, method: 'credit', starts_at: q.starts_at, by: o.name })
    return Response.json({ done: true, ...r })
  }
  const order = await rzp('POST', '/orders', { amount: q.amount_paise, currency: 'INR', receipt: `eb-${Date.now()}`,
    notes: { shop_id: o.shopId, plan: q.plan, period: q.period, extra: String(q.extra_branches) } }).catch((e) => ({ error: e.message }))
  if ((order as any).error) return Response.json({ error: 'Could not start the payment. Please try again.' }, { status: 502 })
  const { error: e2 } = await svc.from('eb_payments').insert({ shop_id: o.shopId, kind: 'once', plan: q.plan, period: q.period, extra_branches: q.extra_branches,
    amount_paise: q.amount_paise, credit_paise: q.credit_paise, rzp_order_id: (order as any).id, period_start: q.starts_at, period_end: q.ends_at, created_by_name: o.name })
  if (e2) return Response.json({ error: 'Could not start the payment. Please try again.' }, { status: 500 })
  return Response.json({ key: process.env.RAZORPAY_KEY_ID, order_id: (order as any).id, amount: q.amount_paise, description: planLabel(q.plan, q.period, q.extra_branches),
    contact: o.user.phone ? '+' + o.user.phone : undefined })
}
