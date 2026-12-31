import { ownerShop } from '@/lib/billing'
import { supabaseService } from '@/lib/supabase-server'
import { rzp, rzpReady, planLabel } from '@/lib/razorpay'

export const dynamic = 'force-dynamic'

// Set up auto-pay (UPI AutoPay or card) for a plan. If the shop has paid time left, the first
// charge is when it ends. A higher plan is paid with Pay now first (the difference), then auto-pay.
export async function POST(req: Request) {
  const o = await ownerShop(); if (!o) return Response.json({ error: 'Only the owner can set up auto-pay' }, { status: 403 })
  if (!rzpReady()) return Response.json({ error: 'Online payment is not switched on yet. Please contact Bazaarly.' }, { status: 503 })
  const b = await req.json().catch(() => ({}))
  const { data: q, error } = await o.sb.rpc('eb_quote_plan', { p_plan: b.plan, p_period: b.period, p_extra: Number(b.extra) || 0 })
  if (error) return Response.json({ error: error.message }, { status: 400 })
  if (q.kind === 'upgrade') return Response.json({ error: 'For a higher plan, first use Pay now (you only pay the difference). Then set up auto-pay.' }, { status: 400 })
  const svc = supabaseService()
  const { data: shop } = await svc.from('eb_shop').select('autopay_subscription,autopay_status').eq('id', o.shopId).single()
  if (shop?.autopay_subscription && ['active', 'authenticated'].includes(shop.autopay_status)) return Response.json({ error: 'Auto-pay is already on. Turn it off first to change it.' }, { status: 400 })
  // One Razorpay plan per price, made once and reused
  const key = `${q.plan}-${q.period}-${q.extra_branches}`
  let { data: pl } = await svc.from('eb_rzp_plans').select('rzp_plan_id').eq('key', key).maybeSingle()
  if (!pl) {
    const made = await rzp('POST', '/plans', { period: q.period === 'year' ? 'yearly' : 'monthly', interval: 1,
      item: { name: planLabel(q.plan, q.period, q.extra_branches), amount: q.price_paise, currency: 'INR' } })
    await svc.from('eb_rzp_plans').insert({ key, rzp_plan_id: made.id }); pl = { rzp_plan_id: made.id }
  }
  const later = new Date(q.starts_at).getTime() > Date.now() + 60000
  const sub = await rzp('POST', '/subscriptions', { plan_id: pl.rzp_plan_id, total_count: q.period === 'year' ? 10 : 120, customer_notify: 1,
    ...(later ? { start_at: Math.floor(new Date(q.starts_at).getTime() / 1000) } : {}),
    notes: { shop_id: o.shopId, plan: q.plan, period: q.period, extra: String(q.extra_branches) } }).catch((e) => ({ error: e.message }))
  if ((sub as any).error) return Response.json({ error: 'Could not start auto-pay. Please try again.' }, { status: 502 })
  await svc.from('eb_shop').update({ autopay_subscription: (sub as any).id, autopay_status: 'created' }).eq('id', o.shopId)
  return Response.json({ key: process.env.RAZORPAY_KEY_ID, subscription_id: (sub as any).id, description: planLabel(q.plan, q.period, q.extra_branches),
    first_charge: later ? q.starts_at : null, contact: o.user.phone ? '+' + o.user.phone : undefined })
}

// Turn auto-pay off: no more charges; the time already paid for stays.
export async function DELETE() {
  const o = await ownerShop(); if (!o) return Response.json({ error: 'Only the owner can change auto-pay' }, { status: 403 })
  const svc = supabaseService()
  const { data: shop } = await svc.from('eb_shop').select('autopay_subscription').eq('id', o.shopId).single()
  if (!shop?.autopay_subscription) return Response.json({ error: 'Auto-pay is not on' }, { status: 400 })
  await rzp('POST', `/subscriptions/${shop.autopay_subscription}/cancel`, { cancel_at_cycle_end: 0 }).catch(() => null)
  await svc.from('eb_shop').update({ autopay_status: 'cancelled' }).eq('id', o.shopId)
  await svc.from('eb_activity_log').insert({ shop_id: o.shopId, user_name: o.name, action: 'autopay.off', details: {} })
  return Response.json({ done: true })
}
