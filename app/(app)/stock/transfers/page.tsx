import Link from 'next/link'
import { requireStaff } from '@/lib/staff'
import { supabaseServer } from '@/lib/supabase-server'
import { loadBranches } from '@/lib/branch'
import { SendTransfer, ReceiveTransfer, CancelTransfer } from './Actions'

export const dynamic = 'force-dynamic'
const dt = (x: string | null) => x ? new Date(x).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : ''

// Moving pieces between branches (decision 109). A piece is in transit until the other branch receives it.
export default async function Transfers() {
  const staff = await requireStaff()
  const br = await loadBranches()
  const sb = supabaseServer()
  const [{ data: branches }, { data: list }] = await Promise.all([
    sb.from('eb_branches').select('id,name').eq('active', true).order('created_at'),
    sb.from('eb_transfers').select('*, eb_transfer_lines(tag)').order('sent_at', { ascending: false }).limit(100)])
  const name = (id: string) => (branches ?? []).find((b) => b.id === id)?.name ?? '?'
  const cur = br.current?.branch_id
  const mine = (list ?? []).filter((t) => !cur || t.from_branch === cur || t.to_branch === cur)
  const incoming = mine.filter((t) => t.status === 'sent' && t.to_branch === cur)
  const canSend = staff.role !== 'cashier' && !!cur
  return (
    <>
      <p style={{ marginBottom: 6 }}><Link href="/stock">← Stock</Link></p>
      <h1>Stock transfers</h1>
      <p className="sub">Send pieces from {br.current ? <b>{br.current.name}</b> : 'a branch'} to another branch. They show as <b>in transit</b> and cannot be billed until the other branch receives them.</p>
      {(branches ?? []).length < 2 && <div className="banner warn">The shop has one branch. Add a branch in Settings to move stock between branches.</div>}
      {incoming.length > 0 && <div className="banner ok"><b>{incoming.length} transfer{incoming.length > 1 ? 's' : ''} waiting to be received here.</b> Check the pieces, then press Receive.</div>}
      <div className="grid2" style={{ alignItems: 'start' }}>
        <div className="card num" style={{ overflowX: 'auto' }}><b>Transfers{br.current ? ` in and out of ${br.current.name}` : ''}</b>
          <table className="t" style={{ marginTop: 6 }}><thead><tr><th>No.</th><th>From → To</th><th>Pieces</th><th>Status</th><th></th></tr></thead><tbody>
            {mine.map((t) => <tr key={t.id}>
              <td>TR-{String(t.transfer_no).padStart(4, '0')}<div style={{ fontSize: 12, color: 'var(--muted)' }}>{dt(t.sent_at)} · {t.sent_by_name}</div></td>
              <td>{name(t.from_branch)} → {name(t.to_branch)}{t.note && <div style={{ fontSize: 12, color: 'var(--muted)' }}>{t.note}</div>}</td>
              <td>{t.pieces} · {Number(t.net_g).toFixed(3)} g<div style={{ fontSize: 12, color: 'var(--muted)' }}>{t.eb_transfer_lines.map((l: any) => l.tag).join(', ')}</div></td>
              <td><span className={`tag ${t.status === 'sent' ? 'gold' : t.status === 'cancelled' ? 'grey' : ''}`}>{t.status === 'sent' ? 'In transit' : t.status === 'received' ? 'Received' : 'Cancelled'}</span>
                {t.status === 'received' && <div style={{ fontSize: 12, color: 'var(--muted)' }}>{dt(t.received_at)} · {t.received_by_name}</div>}
                {t.status === 'cancelled' && <div style={{ fontSize: 12, color: 'var(--muted)' }}>{t.cancelled_reason}</div>}</td>
              <td>{t.status === 'sent' && t.to_branch === cur && <ReceiveTransfer id={t.id} />}
                {t.status === 'sent' && t.from_branch === cur && staff.role !== 'cashier' && <CancelTransfer id={t.id} />}</td></tr>)}
            {!mine.length && <tr><td colSpan={5} style={{ color: 'var(--muted)' }}>No transfers yet.</td></tr>}</tbody></table></div>
        {canSend && (branches ?? []).length > 1 && <SendTransfer to={(branches ?? []).filter((b) => b.id !== cur)} />}
      </div>
    </>
  )
}
