import { requireStaff } from '@/lib/staff'
import { supabaseServer } from '@/lib/supabase-server'
import { inr } from '@/lib/format'

export const dynamic = 'force-dynamic'

type Row = { id: number; at: string; user_name: string | null; action: string; details: Record<string, unknown> }

function describe(r: Row): string {
  const d = r.details as Record<string, any>
  switch (r.action) {
    case 'rates.saved': return 'Set rates: ' + (d.changes ?? []).map((c: any) => `${c.purity} ${c.old == null ? '' : inr(Number(c.old)) + ' → '}${inr(Number(c.new))}`).join(', ')
    case 'purity.added': return `Added purity ${d.code} (${d.metal}, ${d.fineness}%)`
    case 'owner.claimed': return 'Set up Ease Bill as owner'
    case 'staff.added': return `Added ${d.name} as ${d.role}`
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
    default: return r.action
  }
}

export default async function ActivityPage() {
  await requireStaff(['owner', 'manager'])
  const { data } = await supabaseServer().from('eb_activity_log').select('id,at,user_name,action,details').order('id', { ascending: false }).limit(200)
  return (
    <>
      <h1>Activity log</h1>
      <p className="sub">Every important action, with who did it and when. Nobody, including the owner, can change or delete these lines.</p>
      <div className="card">
        <table className="t num">
          <thead><tr><th style={{ width: 190 }}>When</th><th style={{ width: 160 }}>Who</th><th>What</th></tr></thead>
          <tbody>{((data ?? []) as Row[]).map((r) => (
            <tr key={r.id}><td>{new Date(r.at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</td><td>{r.user_name ?? '—'}</td><td>{describe(r)}</td></tr>))}
            {!data?.length && <tr><td colSpan={3} style={{ color: 'var(--muted)' }}>Nothing yet.</td></tr>}</tbody>
        </table>
      </div>
    </>
  )
}
