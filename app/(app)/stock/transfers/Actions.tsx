'use client'
import { useState } from 'react'
import { useRpc } from '@/lib/useRpc'

export function SendTransfer({ to }: { to: { id: string; name: string }[] }) {
  const { run, busy, err } = useRpc()
  const [dest, setDest] = useState(to[0]?.id ?? '')
  const [tags, setTags] = useState('')
  const [note, setNote] = useState('')
  const list = tags.split(/[\s,]+/).map((t) => t.trim().toUpperCase()).filter(Boolean)
  return (
    <div className="card"><b>Send pieces</b>
      {err && <div className="banner err" style={{ marginTop: 8 }} role="alert">{err}</div>}
      <label className="f" htmlFor="tr-to">To branch</label>
      <select id="tr-to" className="in" value={dest} onChange={(e) => setDest(e.target.value)}>{to.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
      <label className="f" htmlFor="tr-tags">Tags (scan one after another, or type with spaces or commas)</label>
      <textarea id="tr-tags" className="in" rows={4} value={tags} onChange={(e) => setTags(e.target.value)} />
      <p style={{ fontSize: 12.5, color: 'var(--muted)', marginTop: 4 }}>{list.length} piece{list.length === 1 ? '' : 's'}</p>
      <label className="f" htmlFor="tr-note">Note (optional)</label>
      <input id="tr-note" className="in" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Sent with Ravi by bus" />
      <button className="btn pri" style={{ marginTop: 12 }} disabled={busy || !list.length || !dest}
        onClick={async () => { if (await run('eb_send_transfer', { p_to: dest, p_tags: list, p_note: note })) { setTags(''); setNote('') } }}>Send {list.length || ''} piece{list.length === 1 ? '' : 's'}</button>
    </div>
  )
}

export function ReceiveTransfer({ id }: { id: string }) {
  const { run, busy, err } = useRpc()
  return <><button className="btn pri" style={{ padding: '4px 10px', fontSize: 12 }} disabled={busy} onClick={() => run('eb_receive_transfer', { p_id: id })}>Receive</button>{err && <div style={{ color: 'var(--maroon)', fontSize: 12 }}>{err}</div>}</>
}

export function CancelTransfer({ id }: { id: string }) {
  const { run, busy, err } = useRpc()
  return <><button className="btn" style={{ padding: '4px 10px', fontSize: 12 }} disabled={busy}
    onClick={() => { const r = window.prompt('Why cancel this transfer? The pieces come back into stock here.'); if (r) run('eb_cancel_transfer', { p_id: id, p_reason: r }) }}>Cancel</button>{err && <div style={{ color: 'var(--maroon)', fontSize: 12 }}>{err}</div>}</>
}
