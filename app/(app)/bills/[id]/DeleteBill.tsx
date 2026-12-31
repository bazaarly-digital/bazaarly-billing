'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { supabaseBrowser } from '@/lib/supabase-browser'
import { rs } from '@/lib/money'

const REASONS = ['Wrong items', 'Wrong price', 'Customer did not take it', 'Made twice']
export default function DeleteBill({ id, no, total }: { id: string; no: string; total: number }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [why, setWhy] = useState('')
  const [err, setErr] = useState('')
  if (!open) return <button className="btn" style={{ marginTop: 14, color: 'var(--maroon)' }} onClick={() => setOpen(true)}>Delete bill…</button>
  async function go() { const { error } = await supabaseBrowser().rpc('eb_delete_bill', { p_id: id, p_reason: why }); if (error) setErr(error.message); else router.refresh() }
  return (
    <div className="card" style={{ marginTop: 14, borderColor: '#e7b9c5', maxWidth: 760 }}>
      <b>Delete bill {no}?</b>
      <p className="sub" style={{ marginTop: 4 }}>₹{rs(total)}. The pieces go back to stock; old gold, scheme money and points go back to the customer; dues are cancelled. The bill stays in the list marked Deleted, because GST needs every number. This is saved in the activity log. If you give money back in cash, note it as Cash out on the Day close page.</p>
      {err && <div className="banner err">{err}</div>}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{REASONS.map((r) => <button key={r} className="btn" style={{ padding: '6px 12px', fontSize: 13 }} onClick={() => setWhy(r)}>{r}</button>)}</div>
      <label className="f" htmlFor="why">Why</label><input id="why" className="in" value={why} onChange={(e) => setWhy(e.target.value)} placeholder="Tap a reason above, or type it" />
      <div style={{ display: 'flex', gap: 8, marginTop: 12 }}><button className="btn" onClick={() => setOpen(false)}>Keep bill</button>
        <button className="btn" style={{ background: 'var(--maroon)', color: '#fff', borderColor: 'var(--maroon)' }} disabled={why.trim().length < 3} onClick={go}>Delete bill</button></div>
    </div>
  )
}
