export type SchemeRow = { id: string; scheme_no: string; plan_name: string; joined_on: string; months: number; monthly_amount: number; bonus_given: number; used: number; status: string; eb_scheme_payments: { amount: number; instalments: number }[] }
export function schemeFigures(s: SchemeRow) {
  const paid = s.eb_scheme_payments.reduce((a, p) => a + Number(p.amount), 0)
  const count = s.eb_scheme_payments.reduce((a, p) => a + Number(p.instalments), 0)
  const d = new Date(s.joined_on + 'T00:00:00'); d.setMonth(d.getMonth() + count)
  const nextDue = s.status === 'running' ? d.toISOString().slice(0, 10) : null
  return { paid, count, nextDue, left: paid + Number(s.bonus_given) - Number(s.used) }
}
export function bonusText(type: string, value: number, monthly: number) {
  if (type === 'instalments') return `shop adds ${Number(value)} instalment${Number(value) === 1 ? '' : 's'} (₹${(Number(value) * Number(monthly)).toLocaleString('en-IN')})`
  if (type === 'fixed') return `shop adds ₹${Number(value).toLocaleString('en-IN')}`
  return 'no bonus'
}
export const fmtDate = (x: string) => new Date(x + (x.length === 10 ? 'T00:00:00' : '')).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
