import { NextResponse, type NextRequest } from 'next/server'
import { supabaseServer } from '@/lib/supabase-server'
import { buildReport, toCsv, REPORTS, type Kind } from '@/lib/reports'

export const dynamic = 'force-dynamic'
export async function GET(req: NextRequest) {
  const sb = supabaseServer()
  const { data: { user } } = await sb.auth.getUser()
  if (!user) return new NextResponse('Sign in first', { status: 401 })
  const { data: staff } = await sb.from('eb_staff').select('role,active').eq('user_id', user.id).maybeSingle()
  if (!staff?.active || !['owner', 'manager'].includes(staff.role)) return new NextResponse('Only the owner or a manager can download reports', { status: 403 })
  const u = req.nextUrl.searchParams
  const kind = (REPORTS.some(([k]) => k === u.get('r')) ? u.get('r') : 'daily') as Kind
  const d = (s: string | null) => (/^\d{4}-\d{2}-\d{2}$/.test(s ?? '') ? s! : new Date().toISOString().slice(0, 10))
  const from = d(u.get('from')), to = d(u.get('to'))
  const csv = toCsv(await buildReport(kind, from, to))
  return new NextResponse(csv, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="ease-bill-${kind}-${from}-to-${to}.csv"` } })
}
