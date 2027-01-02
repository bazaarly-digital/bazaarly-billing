import { requireStaff } from '@/lib/staff'
import { supabaseServer } from '@/lib/supabase-server'
import { inr } from '@/lib/format'

export const dynamic = 'force-dynamic'

type Row = { id: number; at: string; user_name: string | null; action: string; details: Record<string, unknown> }

function describe(r: Row): string {
  const d = r.details as Record<string, any>
  switch (r.action) {
    case 'rates.saved': return (d.branch ? `Set ${d.branch}'s own rates: ` : 'Set rates: ') + (d.changes ?? []).map((c: any) => `${c.purity} ${c.old == null ? '' : inr(Number(c.old)) + ' → '}${inr(Number(c.new))}`).join(', ')
    case 'purity.added': return `Added purity ${d.code} (${d.metal}, ${d.fineness}%)`
    case 'owner.claimed': return 'Set up Ease Bill as owner'
    case 'shop.created': return `Created the shop ${d.shop_name} and started the free trial`
    case 'staff.added': return `Added ${d.name} as ${d.role}${d.all_branches ? ' (all branches)' : d.branch ? ` at ${d.branch}` : ''}`
    case 'plan.paid': return `${d.kind === 'autopay' ? 'Auto-pay paid' : d.kind === 'manual' ? 'Paid Bazaarly directly' : 'Paid'} ₹${Number(d.amount).toLocaleString('en-IN')} for ${String(d.plan).charAt(0).toUpperCase() + String(d.plan).slice(1)} (${d.period === 'year' ? 'yearly' : 'monthly'}${d.extra_branches ? `, +${d.extra_branches} branches` : ''}) until ${new Date(d.until).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })} · receipt ${d.receipt_no}`
    case 'autopay.off': return 'Turned off auto-pay'
    case 'terms.agreed': return `Agreed to the Terms of Service and Privacy Policy (version ${d.version})`
    case 'help.allowed': return `Let Bazaarly help until ${new Date(d.until).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })} (${d.can_edit ? 'can make changes' : 'view only'})`
    case 'help.stopped': return 'Stopped Bazaarly\'s help'
    case 'help.entered': return `Bazaarly support signed in (${d.can_edit ? 'can make changes' : 'view only'})`
    case 'cc.trial_extended': return `Bazaarly extended the free trial by ${d.days} day${d.days === 1 ? '' : 's'}, until ${new Date(d.until).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}`
    case 'cc.paused': return `Bazaarly paused the shop: "${d.message}"`
    case 'cc.resumed': return 'Bazaarly let the shop continue'
    case 'autopay.halted': return 'Auto-pay could not charge the plan'
    case 'staff.password_set': return `Set a new password for ${d.name}`
    case 'plan.set': return `Plan set to ${String(d.plan).charAt(0).toUpperCase() + String(d.plan).slice(1)}${d.paid_until ? `, paid until ${new Date(d.paid_until).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}` : ''}${d.extra_branches ? ` (+${d.extra_branches} branches)` : ''}`
    case 'rates.branch_cleared': return `${d.branch} went back to the shop's rate`
    case 'branch.added': return `Added the branch ${d.name}${d.bill_prefix ? ` (bills ${d.bill_prefix}/…)` : ''}`
    case 'branch.changed': return `Changed the branch ${d.name}${d.active === false ? ' (closed)' : ''}`
    case 'transfer.sent': return `Sent ${d.pieces} piece${d.pieces === 1 ? '' : 's'} (${Number(d.net_g).toFixed(3)} g) to ${d.to}`
    case 'transfer.received': return `Received transfer TR-${String(d.transfer_no).padStart(4, '0')} from ${d.from} (${d.pieces} pieces)`
    case 'transfer.cancelled': return `Cancelled transfer TR-${String(d.transfer_no).padStart(4, '0')}: ${d.reason}`
    case 'staff.disabled': return `Turned off ${d.name}`
    case 'staff.enabled': return `Turned on ${d.name}`
    case 'item.added': return `Added item name ${d.name}`
    case 'item.changed': return `Changed item name ${d.name}`
    case 'piece.added': return `Added piece ${d.tag} (${d.item})`
    case 'piece.changed': return `Changed piece ${d.tag}: ` + Object.entries(d.changes ?? {}).filter(([k]) => !['id'].includes(k)).map(([k, v]: any) => `${k} ${v.old ?? '—'} → ${v.new ?? '—'}`).join(', ')
    case 'piece.removed': return `Removed piece ${d.tag}: ${d.reason}`
    case 'bill.created': return `Bill ${d.bill_no} ₹${Number(d.total).toLocaleString('en-IN')}${Number(d.discount) > 0 ? ` (discount ₹${Number(d.discount).toLocaleString('en-IN')})` : ''}`
    case 'bill.deleted': return `Deleted bill ${d.bill_no}: ${d.reason}`
    case 'bill.price_changed': return `Bill ${d.bill_no}, ${d.tag}: VA ${d.va_pct?.old}% → ${d.va_pct?.new}%, making ${d.making?.old} → ${d.making?.new}`
    case 'settings.changed': return 'Changed settings: ' + Object.keys(d.changes ?? {}).join(', ')
    case 'bill_no.set': return `Next bill number set from ${d.old} to ${d.new}`
    case 'customer.added': return `Added customer ${d.name}`
    case 'customer.changed': return `Changed customer ${d.name}: ` + Object.entries(d.changes ?? {}).map(([k, v]: any) => `${k} ${v.old ?? '—'} → ${v.new ?? '—'}`).join(', ')
    case 'points.adjusted': return `Points ${d.change > 0 ? '+' : ''}${d.change}: ${d.reason}`
    case 'dues.collected': return `Dues ₹${Number(d.amount).toLocaleString('en-IN')} collected by ${d.method} (₹${Number(d.left).toLocaleString('en-IN')} left)`
    case 'old_gold.taken': return `Old gold voucher ${d.voucher_no}: ${d.fine_g} g fine, ₹${Number(d.value).toLocaleString('en-IN')}${Number(d.value) !== Number(d.computed) ? ` (worked out ₹${Number(d.computed).toLocaleString('en-IN')})` : ''}`
    case 'old_gold.paid_out': return `Old gold ${d.voucher_no} paid out ₹${Number(d.amount).toLocaleString('en-IN')} by ${d.method}`
    case 'old_gold.cancelled': return `Old gold ${d.voucher_no} cancelled: ${d.reason}`
    case 'plan.added': return `Added scheme plan ${d.plan?.name}`
    case 'plan.changed': return `Changed scheme plan ${d.name}: ` + Object.entries(d.changes ?? {}).map(([k, v]: any) => `${k} ${v.old} → ${v.new}`).join(', ')
    case 'scheme.joined': return `Scheme ${d.scheme_no} joined (${d.plan})`
    case 'scheme.paid': return `Scheme ${d.scheme_no}: ${d.instalments} instalment(s), ₹${Number(d.amount).toLocaleString('en-IN')} by ${d.method}`
    case 'scheme.ready': return `Scheme ${d.scheme_no} fully paid, ready to use`
    case 'scheme.closed_early': return `Scheme ${d.scheme_no} closed early: ${d.reason}`
    case 'cash.out': return `Cash out ₹${Number(d.amount).toLocaleString('en-IN')}: ${d.reason}`
    case 'cash.out_cancelled': return `Cancelled cash out ₹${Number(d.amount).toLocaleString('en-IN')}: ${d.reason}`
    case 'day.closed': return `Closed ${d.date}: counted ₹${Number(d.counted).toLocaleString('en-IN')}, ${Number(d.difference) === 0 ? 'matches' : `${Number(d.difference) < 0 ? 'short' : 'over'} ₹${Math.abs(Number(d.difference)).toLocaleString('en-IN')}`}${d.note ? ` (${d.note})` : ''}`
    case 'day.reopened': return `Reopened ${d.date}: ${d.reason}`
    case 'bill.link_off': return `Turned off the customer link for bill ${d.bill_no}`
    case 'bill.link_on': return `Turned on the customer link for bill ${d.bill_no}`
    default: return r.action
  }
}

export default async function ActivityPage() {
  await requireStaff(['owner', 'manager'])
  const { data } = await supabaseServer().from('eb_activity_log').select('id,at,user_name,action,details,eb_branches(name)').order('id', { ascending: false }).limit(200)
  return (
    <>
      <h1>Activity log</h1>
      <p className="sub">Every important action, with who did it and when. Nobody, including the owner, can change or delete these lines.</p>
      <div className="card">
        <table className="t num">
          <thead><tr><th style={{ width: 190 }}>When</th><th style={{ width: 160 }}>Who</th><th>What</th></tr></thead>
          <tbody>{((data ?? []) as Row[]).map((r) => (
            <tr key={r.id}><td>{new Date(r.at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</td><td>{r.user_name ?? '—'}{(r as any).eb_branches?.name && <div style={{ fontSize: 12, color: 'var(--muted)' }}>{(r as any).eb_branches.name}</div>}</td><td>{describe(r)}</td></tr>))}
            {!data?.length && <tr><td colSpan={3} style={{ color: 'var(--muted)' }}>Nothing yet.</td></tr>}</tbody>
        </table>
      </div>
    </>
  )
}
