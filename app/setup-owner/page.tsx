'use client'
import { useState } from 'react'
import { supabaseBrowser } from '@/lib/supabase-browser'

export default function SetupOwner() {
  const [name, setName] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr('')
    const { error } = await supabaseBrowser().rpc('eb_claim_owner', { p_name: name })
    if (error) { setErr(error.message); setBusy(false); return }
    window.location.href = '/rates'
  }
  return (
    <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center' }}>
      <form onSubmit={submit} className="card" style={{ width: 440 }}>
        <h1>Set up Ease Bill</h1>
        <p className="sub">Ease Bill has no owner yet. As the shop&apos;s store admin, you become the Owner. After this, only you can add staff.</p>
        {err && <div className="banner err">{err}</div>}
        <label className="f" htmlFor="n">Your name (shown on bills and in the activity log)</label>
        <input id="n" className="in" value={name} onChange={(e) => setName(e.target.value)} required maxLength={60} />
        <button className="btn pri" style={{ marginTop: 16 }} disabled={busy}>Become the owner</button>
      </form>
    </div>
  )
}
