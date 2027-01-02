import { supabaseService } from '@/lib/supabase-server'
import { msg91Send } from '@/lib/msg91'
import { sendEmail, dailySummaryHtml } from '@/lib/email'

export const dynamic = 'force-dynamic'
export const fetchCache = 'force-no-store'   // never reuse an earlier answer from the database

// Once a day (vercel.json): lower plans paid in advance switch on, and reminder SMS go out
// 3 days before and on the last day of a trial or plan (shops without auto-pay), and the CEO gets
// one summary email (decision 119).
export async function GET(req: Request) {
  if (!process.env.CRON_SECRET || req.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) return Response.json({ error: 'Not allowed' }, { status: 401 })
  const svc = supabaseService()
  const { data: switched } = await svc.rpc('eb_apply_next_plans')
  const { data: due } = await svc.rpc('eb_take_reminders')
  let sent = 0
  for (const r of (due ?? []) as any[]) {
    const date = new Date(r.ends_at).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric' })
    if (await msg91Send(process.env.MSG91_REMINDER_TEMPLATE_ID, r.phone, { shop: String(r.shop_name ?? '').slice(0, 30), date, days: r.kind === 'd3' ? '3 days' : 'today' })) sent++
  }
  // 30 days before a long-ended shop's data can be deleted (decision 122). Counted as warned only when sent.
  const { data: warn } = await svc.rpc('eb_deletion_warnings_due')
  let warned = 0
  for (const w of (warn ?? []) as any[]) {
    const date = new Date(w.delete_on).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric' })
    if (await msg91Send(process.env.MSG91_DELETION_TEMPLATE_ID, w.phone, { shop: String(w.shop_name ?? '').slice(0, 30), date })) {
      await svc.rpc('eb_mark_deletion_warned', { p_shop: w.shop_id }); warned++
    }
  }
  let emailed = false
  if (process.env.BAZAARLY_ALERT_EMAIL) {
    const { data: d } = await svc.rpc('eb_cc_daily')
    if (d) { const m = dailySummaryHtml(d); emailed = await sendEmail(process.env.BAZAARLY_ALERT_EMAIL, m.subject, m.html) }
  }
  return Response.json({ switched, reminders: (due ?? []).length, sent, deletion_warnings: (warn ?? []).length, warned, emailed })
}
