import { supabaseServer } from './supabase-server'

export type Purity = { id: string; metal: string; code: string; label: string; fineness_pct: number; is_base: boolean; fill_from_base: boolean; sort: number }
export type Rate = { rate_date: string; purity_id: string; rate_per_g: number; set_by_name: string | null; set_at: string; branch_id: string | null }

export function todayIST(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date())
}

// Rates as the current branch sees them: its own rate for a day where it set one, else the shop's.
export async function loadRates(days = 8) {
  const sb = supabaseServer()
  const today = todayIST()
  const from = new Date(Date.parse(today) - days * 86400000).toISOString().slice(0, 10)
  const [{ data: purities }, { data: rates }, { data: branch }] = await Promise.all([
    sb.from('eb_purities').select('*').eq('active', true).order('sort'),
    sb.from('eb_daily_rates').select('*').gte('rate_date', from).order('rate_date', { ascending: false }),
    sb.rpc('eb_branch_id'),
  ])
  const ps = (purities ?? []).map((p) => ({ ...p, fineness_pct: Number(p.fineness_pct) })) as Purity[]
  const all = (rates ?? []).map((r) => ({ ...r, rate_per_g: Number(r.rate_per_g) })) as Rate[]
  const rs = all.filter((r) => r.branch_id === null || (branch && r.branch_id === branch))
    .filter((r, _, arr) => r.branch_id !== null || !arr.some((o) => o.branch_id !== null && o.rate_date === r.rate_date && o.purity_id === r.purity_id))
  const todayRates = rs.filter((r) => r.rate_date === today)
  const missing = ps.filter((p) => !todayRates.some((r) => r.purity_id === p.id))
  const branchOwn = todayRates.some((r) => r.branch_id !== null)
  return { today, purities: ps, rates: rs, todayRates, missing, branchOwn }
}
