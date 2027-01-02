import { ownerShop, recordPayment } from '@/lib/billing'
import { supabaseService } from '@/lib/supabase-server'
import { okOrderSig, okSubSig, rzp } from '@/lib/razorpay'

export const dynamic = 'force-dynamic'

// Razorpay checkout finished in the browser. Its signature is checked here with our secret, so a
// made-up "success" cannot switch a plan on. (The webhook records the same payment too, once.)
export async function POST(req: Request) {
  const o = await ownerShop(); if (!o) return Response.json({ error: 'Only the owner can pay' }, { status: 403 })
  const b = await req.json().catch(() => ({}))
  const svc = supabaseService()
  if (b.razorpay_order_id) {
    if (!okOrderSig(b.razorpay_order_id, b.razorpay_payment_id, b.razorpay_signature)) return Response.json({ error: 'Payment could not be confirmed' }, { status: 400 })
    const { data: row } = await svc.from('eb_payments').select('*').eq('rzp_order_id', b.razorpay_order_id).eq('shop_id', o.shopId).maybeSingle()
    if (!row) return Response.json({ error: 'Payment not found' }, { status: 404 })
    const pay = await rzp('GET', `/payments/${b.razorpay_payment_id}`).catch(() => null)
    const r = await recordPayment({ shop_id: o.shopId, kind: 'once', plan: row.plan, period: row.period, extra_branches: row.extra_branches, amount_paise: row.amount_paise,
      credit_paise: row.credit_paise, rzp_order_id: row.rzp_order_id, rzp_payment_id: b.razorpay_payment_id, method: pay?.method ?? null, starts_at: row.period_start, by: o.name })
    return Response.json({ done: true, ...r })
  }
  if (b.razorpay_subscription_id) {
    if (!okSubSig(b.razorpay_payment_id, b.razorpay_subscription_id, b.razorpay_signature)) return Response.json({ error: 'Auto-pay could not be confirmed' }, { status: 400 })
    const sub = await rzp('GET', `/subscriptions/${b.razorpay_subscription_id}`)
    if (sub?.notes?.shop_id !== o.shopId) return Response.json({ error: 'Auto-pay not found' }, { status: 404 })
    await svc.from('eb_shop').update({ autopay_subscription: sub.id, autopay_status: sub.status === 'active' ? 'active' : 'authenticated' }).eq('id', o.shopId)
    // Starting now: the first charge is this payment. Starting later: this was only the mandate.
    if (sub.status === 'active' || !sub.start_at || sub.start_at * 1000 <= Date.now() + 60000) {
      const pay = await rzp('GET', `/payments/${b.razorpay_payment_id}`).catch(() => null)
      if (pay && pay.status === 'captured' && pay.amount >= 100) {
        const r = await recordPayment({ shop_id: o.shopId, kind: 'autopay', plan: sub.notes.plan, period: sub.notes.period, extra_branches: Number(sub.notes.extra) || 0,
          amount_paise: pay.amount, rzp_payment_id: pay.id, rzp_subscription_id: sub.id, method: pay.method, by: o.name })
        return Response.json({ done: true, autopay: true, ...r })
      }
    }
    return Response.json({ done: true, autopay: true })
  }
  return Response.json({ error: 'Bad request' }, { status: 400 })
}
