import { supabaseService } from '@/lib/supabase-server'
import { msg91Send } from '@/lib/msg91'

export const dynamic = 'force-dynamic'
export const fetchCache = 'force-no-store'   // never reuse an earlier answer from the database

// Once a day (vercel.json): lower plans paid in advance switch on, and reminder SMS go out
// 3 days before and on the last day of a trial or plan (shops without auto-pay).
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
  return Response.json({ switched, reminders: (due ?? []).length, sent })
}
