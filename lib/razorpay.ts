import { createHmac, timingSafeEqual } from 'crypto'

// Razorpay, server side only (decision 115). Keys come from Vercel: RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET,
// RAZORPAY_WEBHOOK_SECRET. Card and UPI details are typed into Razorpay's own checkout, never into Ease Bill.
const API = () => process.env.RAZORPAY_API || 'https://api.razorpay.com/v1'
export const rzpReady = () => !!(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET)

export async function rzp<T = any>(method: 'GET' | 'POST', path: string, body?: object): Promise<T> {
  const auth = Buffer.from(`${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`).toString('base64')
  const r = await fetch(API() + path, { method, headers: { authorization: 'Basic ' + auth, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(j?.error?.description || `Razorpay error ${r.status}`)
  return j as T
}

function same(a: string, b: string) {
  const x = Buffer.from(a), y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}
const hmac = (secret: string, text: string) => createHmac('sha256', secret).update(text).digest('hex')

// Checkout's answer after a one-time payment: HMAC of "order_id|payment_id"
export const okOrderSig = (orderId: string, paymentId: string, sig: string) =>
  !!process.env.RAZORPAY_KEY_SECRET && same(hmac(process.env.RAZORPAY_KEY_SECRET, `${orderId}|${paymentId}`), sig || '')
// Checkout's answer after setting up auto-pay: HMAC of "payment_id|subscription_id"
export const okSubSig = (paymentId: string, subId: string, sig: string) =>
  !!process.env.RAZORPAY_KEY_SECRET && same(hmac(process.env.RAZORPAY_KEY_SECRET, `${paymentId}|${subId}`), sig || '')
// Webhooks: HMAC of the raw body with the webhook secret
export const okWebhookSig = (body: string, sig: string) =>
  !!process.env.RAZORPAY_WEBHOOK_SECRET && same(hmac(process.env.RAZORPAY_WEBHOOK_SECRET, body), sig || '')

export const PLAN_NAME: Record<string, string> = { starter: 'Starter', standard: 'Standard', pro: 'Pro' }
export const planLabel = (plan: string, period: string, extra: number) =>
  `Ease Bill ${PLAN_NAME[plan]} · ${period === 'year' ? 'yearly' : 'monthly'}${extra ? ` + ${extra} extra branch${extra > 1 ? 'es' : ''}` : ''}`
