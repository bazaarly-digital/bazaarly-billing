import crypto from 'crypto'
import { NextResponse } from 'next/server'
import { checkControlCentre, sha256 } from '@/lib/cc'
import { supabaseService } from '@/lib/supabase-server'

export const dynamic = 'force-dynamic'
export const fetchCache = 'force-no-store'
const UUID = /^[0-9a-f-]{36}$/

// The only things the control centre can do (decision 118). Each runs a server-only eb_cc_ function.
export async function POST(req: Request) {
  const c = await checkControlCentre(req)
  if (!c.ok) return NextResponse.json({ error: c.error }, { status: c.status })
  const b = c.body, sb = supabaseService()
  if (b.action !== 'shops' && b.action !== 'daily' && !UUID.test(b.shop ?? '')) return NextResponse.json({ error: 'Choose a shop' }, { status: 400 })
  const run = async (fn: string, args: Record<string, unknown> = {}) => {
    const { data, error } = await sb.rpc(fn, args)
    return error ? NextResponse.json({ error: error.message }, { status: 400 }) : NextResponse.json({ ok: true, data })
  }
  switch (b.action) {
    case 'shops': return run('eb_cc_shops')
    case 'daily': return run('eb_cc_daily')
    case 'shop': {
      const [{ data, error }, { data: del }] = await Promise.all([sb.rpc('eb_cc_shop', { p_shop: b.shop }), sb.rpc('eb_cc_deletion_state', { p_shop: b.shop })])
      if (error) return NextResponse.json({ error: error.message }, { status: 400 })
      return data ? NextResponse.json({ ok: true, data: { ...data, deletion: del } }) : NextResponse.json({ error: 'Shop not found' }, { status: 404 })
    }
    case 'extend_trial': return run('eb_cc_extend_trial', { p_shop: b.shop, p_days: Number(b.days) })
    case 'record_payment': return run('eb_cc_record_payment', {
      p_shop: b.shop, p_plan: b.plan, p_period: b.period, p_extra: Number(b.extra) || 0, p_amount_paise: Math.round(Number(b.amount_rupees) * 100),
      p_method: b.method, p_reference: String(b.reference ?? '').slice(0, 100), p_start: b.start === 'after' ? 'after' : 'now' })
    case 'pause': return run('eb_cc_pause', { p_shop: b.shop, p_message: String(b.message ?? '').slice(0, 300) })
    case 'resume': return run('eb_cc_resume', { p_shop: b.shop })
    case 'note': return run('eb_cc_add_note', { p_shop: b.shop, p_note: String(b.note ?? '').slice(0, 2000) })
    case 'delete_shop': {
      // only when due (6 months after ending, warned 30+ days ago) and the exact shop name is typed (decision 122)
      const { data: users, error } = await sb.rpc('eb_cc_delete_shop', { p_shop: b.shop, p_confirm: String(b.confirm ?? '') })
      if (error) return NextResponse.json({ error: error.message }, { status: 400 })
      let removed = 0
      for (const u of (users ?? []) as string[]) { const { error: e } = await sb.auth.admin.deleteUser(u); if (!e) removed++ }
      return NextResponse.json({ ok: true, data: { logins_removed: removed } })
    }
    case 'help_link': {
      // a one-time link, good for 2 minutes, that signs the browser in as the shop's "Bazaarly support"
      const ticket = crypto.randomBytes(32).toString('hex')
      const { error } = await sb.rpc('eb_cc_help_ticket', { p_shop: b.shop, p_hash: sha256(ticket) })
      if (error) return NextResponse.json({ error: error.message }, { status: 400 })
      const base = process.env.NEXT_PUBLIC_SITE_URL || new URL(req.url).origin
      return NextResponse.json({ ok: true, data: { url: `${base}/help/enter?t=${ticket}` } })
    }
  }
  return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
}
