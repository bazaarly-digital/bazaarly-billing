'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { supabaseBrowser } from '@/lib/supabase-browser'

const time = (x: string) => new Date(x).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })

// "Let Bazaarly help" (decision 118): 24 hours, view only unless the owner ticks "can make changes"
export default function HelpCard({ until, canEdit }: { until: string | null; canEdit: boolean }) {
  const router = useRouter()
  const [edit, setEdit] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const call = async (fn: 'eb_allow_help' | 'eb_stop_help') => {
    setBusy(true); setErr('')
    const { error } = fn === 'eb_allow_help' ? await supabaseBrowser().rpc(fn, { p_can_edit: edit }) : await supabaseBrowser().rpc(fn)
    setBusy(false)
    if (error) setErr(error.message); else router.refresh()
  }
  return <div className="card" style={{ marginTop: 16 }} id="help">
    <b>Let Bazaarly help</b>
    <p className="sub" style={{ margin: '4px 0 10px' }}>If you need help, Bazaarly can look at your shop for 24 hours with a separate "Bazaarly support" login. Bazaarly cannot see your shop at any other time. Everything they do is in the activity log, and you can stop it any time.</p>
    {err && <div className="banner err">{err}</div>}
    {until ? <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
      <span className="tag">On until {time(until)} · {canEdit ? 'can make changes' : 'view only'}</span>
      <button type="button" className="btn" disabled={busy} onClick={() => call('eb_stop_help')}>Stop now</button>
    </div> : <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
      <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 14 }}><input type="checkbox" checked={edit} onChange={(e) => setEdit(e.target.checked)} /> Bazaarly can also make changes</label>
      <button type="button" className="btn pri" disabled={busy} onClick={() => call('eb_allow_help')}>Allow for 24 hours</button>
    </div>}
  </div>
}
