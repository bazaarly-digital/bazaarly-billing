import crypto from 'crypto'
import { NextResponse } from 'next/server'
import { sha256, supportEmail } from '@/lib/cc'
import { supabaseServer, supabaseService } from '@/lib/supabase-server'

export const dynamic = 'force-dynamic'
export const fetchCache = 'force-no-store'   // never reuse an earlier answer from the database

// Bazaarly opens this from the control centre. The ticket works once, for 2 minutes, and only while
// the owner's "Let Bazaarly help" lasts. It signs this browser in as the shop's "Bazaarly support".
export async function GET(req: Request) {
  const url = new URL(req.url), t = url.searchParams.get('t') ?? ''
  const fail = (m: string) => NextResponse.redirect(new URL('/help/ended?m=' + encodeURIComponent(m), req.url))
  if (!/^[0-9a-f]{64}$/.test(t)) return fail('This help link is not valid.')
  const svc = supabaseService(), hash = sha256(t)
  const { data: ticket } = await svc.from('eb_help_tickets').select('shop_id').eq('hash', hash).is('used_at', null).gt('expires_at', new Date().toISOString()).maybeSingle()
  if (!ticket) return fail('This help link has expired. Open it again from the control centre.')
  // the shop's support login, with a fresh random password each time (nobody knows it)
  const email = supportEmail(ticket.shop_id), password = crypto.randomBytes(24).toString('base64url')
  const { data: uid, error: uidErr } = await svc.rpc('eb_user_id_by_email', { p_email: email })
  if (uidErr) console.error('help/enter lookup', uidErr.message)
  let userId = uid as string | null
  if (userId) {
    const { error } = await svc.auth.admin.updateUserById(userId, { password })
    if (error) { console.error('help/enter update', error.message); return fail('Could not prepare the support login.') }
  } else {
    const { data, error } = await svc.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { name: 'Bazaarly support' } })
    if (error || !data.user) { console.error('help/enter create', error?.message); return fail('Could not prepare the support login.') }
    userId = data.user.id
  }
  const { error: useErr } = await svc.rpc('eb_cc_use_help_ticket', { p_hash: hash, p_support_user: userId })
  if (useErr) return fail(useErr.message)
  const sb = supabaseServer()
  await sb.auth.signOut()
  const { error: inErr } = await sb.auth.signInWithPassword({ email, password })
  if (inErr) return fail('Could not sign in as Bazaarly support.')
  return NextResponse.redirect(new URL('/rates', req.url))
}
