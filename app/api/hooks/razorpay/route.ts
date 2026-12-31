import { recordPayment } from '@/lib/billing'
import { supabaseService } from '@/lib/supabase-server'
import { okWebhookSig } from '@/lib/razorpay'

export const dynamic = 'force-dynamic'

// Razorpay tells us about payments here, including auto-pay renewals and payments where the
// browser was closed before it came back. Signed with RAZORPAY_WEBHOOK_SECRET.
export async function POST(req: Request) {
  const body = await req.text()
  if (!okWebhookSig(body, req.headers.get('x-razorpay-signature') || '')) return Response.json({ error: 'Bad signature' }, { status: 401 })
  const ev = JSON.parse(body)
  const svc = supabaseService()
  const pay = ev?.payload?.payment?.entity, sub = ev?.payload?.subscription?.entity, order = ev?.payload?.order?.entity
  try {
    if (ev.event === 'order.paid' && order && pay) {
      const { data: row } = await svc.from('eb_payments').select('*').eq('rzp_order_id', order.id).maybeSingle()
      if (row && pay.amount === row.amount_paise)
        await recordPayment({ shop_id: row.shop_id, kind: 'once', plan: row.plan, period: row.period, extra_branches: row.extra_branches, amount_paise: row.amount_paise,
          credit_paise: row.credit_paise, rzp_order_id: row.rzp_order_id, rzp_payment_id: pay.id, method: pay.method, starts_at: row.period_start, by: row.created_by_name })
    } else if (ev.event === 'payment.failed' && pay?.order_id) {
      await svc.from('eb_payments').update({ status: 'failed' }).eq('rzp_order_id', pay.order_id).eq('status', 'created')
    } else if (ev.event === 'subscription.charged' && sub && pay && sub.notes?.shop_id) {
      await recordPayment({ shop_id: sub.notes.shop_id, kind: 'autopay', plan: sub.notes.plan, period: sub.notes.period, extra_branches: Number(sub.notes.extra) || 0,
        amount_paise: pay.amount, rzp_payment_id: pay.id, rzp_subscription_id: sub.id, method: pay.method })
      await svc.from('eb_shop').update({ autopay_status: 'active' }).eq('id', sub.notes.shop_id).eq('autopay_subscription', sub.id)
    } else if (sub && sub.notes?.shop_id && /^subscription\.(authenticated|activated|halted|cancelled|completed|paused)$/.test(ev.event)) {
      const st = ev.event.split('.')[1]
      await svc.from('eb_shop').update({ autopay_status: st === 'activated' ? 'active' : st }).eq('id', sub.notes.shop_id).eq('autopay_subscription', sub.id)
      if (st === 'halted') await svc.from('eb_activity_log').insert({ shop_id: sub.notes.shop_id, user_name: 'Auto-pay', action: 'autopay.halted', details: {} })
    }
  } catch (e: any) {
    return Response.json({ error: e.message }, { status: 500 })   // Razorpay retries later
  }
  return Response.json({ ok: true })
}
