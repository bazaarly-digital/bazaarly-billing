// Email through Resend (Bazaarly's account). RESEND_API can point at a test stand-in.
export async function sendEmail(to: string, subject: string, html: string): Promise<boolean> {
  const key = process.env.RESEND_API_KEY, from = process.env.RESEND_FROM
  if (!key || !from || !to) return false
  try {
    const r = await fetch((process.env.RESEND_API || 'https://api.resend.com') + '/emails', {
      method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from, to: [to], subject, html }), cache: 'no-store' })
    return r.ok
  } catch { return false }
}

export const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!))

const day = (x: string) => new Date(x).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short' })
const rs = (p: number) => '₹' + (p / 100).toLocaleString('en-IN')
const PLAN: Record<string, string> = { starter: 'Starter', standard: 'Standard', pro: 'Pro' }

// The CEO's morning summary of Ease Bill shops (decision 119)
export function dailySummaryHtml(d: any): { subject: string; html: string } {
  const sec = (title: string, rows: string[]) => `<h3 style="margin:18px 0 6px;font-size:15px">${title} (${rows.length})</h3>` +
    (rows.length ? `<ul style="margin:0;padding-left:18px;line-height:1.7">${rows.map((r) => `<li>${r}</li>`).join('')}</ul>` : '<p style="margin:0;color:#777">None</p>')
  const who = (x: any) => `${esc(x.shop)}${x.phone ? ` · +${esc(x.phone)}` : ''}`
  const paid = d.payments.reduce((a: number, p: any) => a + p.amount_paise, 0)
  const html = `<div style="font:14px Arial,sans-serif;color:#222;max-width:560px">
    <h2 style="margin:0 0 4px">Ease Bill this morning</h2>
    <p style="margin:0;color:#555">${d.totals.shops} shops · ${d.totals.paying} paying · ${d.totals.trial} on free trial</p>
    ${sec('Failed auto-pay', d.autopay_failed.map(who))}
    ${sec('Payments in the last day', d.payments.map((p: any) => `${esc(p.shop)}: ${rs(p.amount_paise)} ${esc(PLAN[p.plan] ?? p.plan)}${p.kind === 'autopay' ? ' (auto-pay)' : p.kind === 'manual' ? ' (paid to Bazaarly)' : ''} · ${esc(p.receipt_no)}`))}
    ${sec('New sign-ups', d.signups.map(who))}
    ${sec('Trials ending in 3 days', d.trials_ending.map((x: any) => `${who(x)} · ends ${day(x.ends_at)}`))}
    ${sec('Plans ending in 3 days (no auto-pay)', d.plans_ending.map((x: any) => `${who(x)} · ends ${day(x.ends_at)}`))}
    ${sec('Due for deletion (warned 30+ days ago; delete in the control centre)', (d.due_deletion ?? []).map(who))}
    <p style="margin-top:20px;color:#777;font-size:12px">Sent by Ease Bill's daily job. Details are in the control centre.</p></div>`
  const bits = [d.signups.length && `${d.signups.length} new`, d.payments.length && `${rs(paid)} received`, d.autopay_failed.length && `${d.autopay_failed.length} auto-pay failed`].filter(Boolean)
  return { subject: `Ease Bill: ${bits.length ? bits.join(', ') : 'nothing new'}`, html }
}
