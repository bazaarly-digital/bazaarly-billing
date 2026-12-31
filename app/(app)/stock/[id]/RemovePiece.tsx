'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { supabaseBrowser } from '@/lib/supabase-browser'

const REASONS = ['Sent for repair or melting', 'Entered by mistake', 'Damaged', 'Returned to supplier']

export default function RemovePiece({ id, tag }: { id: string; tag: string }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [err, setErr] = useState('')
  if (!open) return <button className="btn" style={{ marginTop: 14, color: 'var(--maroon)' }} onClick={() => setOpen(true)}>Remove from stock…</button>
  async function go() {
    const { error } = await supabaseBrowser().rpc('eb_remove_piece', { p_id: id, p_reason: reason })
    if (error) { setErr(error.message); return }
    router.refresh()
  }
  return (
    <div className="card" style={{ marginTop: 14, maxWidth: 820, borderColor: '#e7b9c5' }}>
      <b>Remove {tag} from stock?</b>
      <p className="sub" style={{ marginTop: 4 }}>The piece is kept in the list as Removed, with your reason in the activity log. It can&apos;t be billed after this.</p>
      {err && <div className="banner err">{err}</div>}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{REASONS.map((r) => <button key={r} type="button" className="btn" style={{ padding: '6px 12px', fontSize: 13 }} onClick={() => setReason(r)}>{r}</button>)}</div>
      <label className="f" htmlFor="why">Why</label>
      <input id="why" className="in" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Tap a reason above, or type it" />
      <div style={{ display: 'flex', gap: 8, marginTop: 12 }}><button className="btn" onClick={() => setOpen(false)}>Keep piece</button><button className="btn" style={{ background: 'var(--maroon)', color: '#fff', borderColor: 'var(--maroon)' }} disabled={reason.trim().length < 3} onClick={go}>Remove piece</button></div>
    </div>
  )
}
