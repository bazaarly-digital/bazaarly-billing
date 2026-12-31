import { createHmac, timingSafeEqual } from 'crypto'

// Supabase "Send SMS" hook (decision 112): Supabase sign-in makes the OTP, and calls this route
// to deliver it through MSG91. The request is signed (Standard Webhooks) with SEND_SMS_HOOK_SECRET,
// so nobody else can use this route to send SMS on Bazaarly's account.
export const dynamic = 'force-dynamic'

function verify(body: string, h: Headers): boolean {
  const secret = process.env.SEND_SMS_HOOK_SECRET || ''
  const id = h.get('webhook-id'), ts = h.get('webhook-timestamp'), sig = h.get('webhook-signature')
  if (!secret || !id || !ts || !sig) return false
  if (Math.abs(Date.now() / 1000 - Number(ts)) > 300) return false   // older than 5 minutes: refuse
  const key = Buffer.from(secret.replace(/^v1,/, '').replace(/^whsec_/, ''), 'base64')
  const want = createHmac('sha256', key).update(`${id}.${ts}.${body}`).digest()
  return sig.split(' ').some((s) => {
    const got = Buffer.from(s.replace(/^v1,/, ''), 'base64')
    return got.length === want.length && timingSafeEqual(got, want)
  })
}

const fail = (status: number, message: string) =>
  Response.json({ error: { http_code: status, message } }, { status })

export async function POST(req: Request) {
  const body = await req.text()
  if (!verify(body, req.headers)) return fail(401, 'Bad signature')
  let phone = '', otp = ''
  try { const j = JSON.parse(body); phone = String(j?.user?.phone ?? ''); otp = String(j?.sms?.otp ?? '') } catch { return fail(400, 'Bad request') }
  phone = phone.replace(/\D/g, '')
  if (!/^91[6-9]\d{9}$/.test(phone) || !/^\d{4,8}$/.test(otp)) return fail(400, 'Only Indian mobile numbers are supported')
  const key = process.env.MSG91_AUTH_KEY, template = process.env.MSG91_TEMPLATE_ID
  if (!key || !template) return fail(500, 'SMS is not set up yet')
  // MSG91 Flow API: the DLT-approved OTP template, with the code in its variable (default name "otp")
  const r = await fetch(process.env.MSG91_URL || 'https://control.msg91.com/api/v5/flow', {
    method: 'POST', headers: { authkey: key, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ template_id: template, short_url: '0', recipients: [{ mobiles: phone, [process.env.MSG91_OTP_VAR || 'otp']: otp }] }),
  }).catch(() => null)
  if (!r || !r.ok) return fail(502, 'Could not send the SMS. Please try again.')
  const res = await r.json().catch(() => ({}))
  if (res?.type === 'error') return fail(502, 'Could not send the SMS. Please try again.')
  return Response.json({})
}
