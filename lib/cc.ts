import crypto from 'crypto'
import { supabaseService } from './supabase-server'

// Requests from Bazaarly's control centre (the website admin panel). Each is signed with
// EASEBILL_CC_SECRET over "<time>.<id>.<body>", must be less than 5 minutes old, and each id
// is accepted once. The admin panel never holds this database's master key (decision 118).
export async function checkControlCentre(req: Request): Promise<{ ok: true; body: any } | { ok: false; status: number; error: string }> {
  const secret = process.env.EASEBILL_CC_SECRET
  if (!secret || secret.length < 32) return { ok: false, status: 503, error: 'The control centre link is not set up' }
  const t = req.headers.get('x-bz-time') ?? '', id = req.headers.get('x-bz-id') ?? '', sig = req.headers.get('x-bz-sig') ?? ''
  const raw = await req.text()
  const want = crypto.createHmac('sha256', secret).update(`${t}.${id}.${raw}`).digest('hex')
  const a = Buffer.from(sig), b = Buffer.from(want)
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return { ok: false, status: 401, error: 'Bad signature' }
  if (!/^\d+$/.test(t) || Math.abs(Date.now() / 1000 - Number(t)) > 300) return { ok: false, status: 401, error: 'Request too old' }
  if (!/^[A-Za-z0-9-]{16,64}$/.test(id)) return { ok: false, status: 400, error: 'Bad request id' }
  const { error } = await supabaseService().rpc('eb_cc_take_request', { p_id: id })
  if (error) return { ok: false, status: 409, error: error.message }
  try { return { ok: true, body: JSON.parse(raw || '{}') } } catch { return { ok: false, status: 400, error: 'Bad JSON' } }
}

export const sha256 = (s: string) => crypto.createHash('sha256').update(s).digest('hex')
// The shop's "Bazaarly support" login (one per shop, never used by anyone else)
export const supportEmail = (shopId: string) => `support-${shopId}@help.easebill.in`
export const isSupportEmail = (e?: string | null) => !!e && /^support-[0-9a-f-]{36}@help\.easebill\.in$/.test(e)
