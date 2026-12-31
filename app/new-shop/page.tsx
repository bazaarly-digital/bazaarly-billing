'use client'
import { useState } from 'react'
import { supabaseBrowser } from '@/lib/supabase-browser'

// Signed in but not part of any shop yet: create one. The full sign-up with mobile OTP comes in S2.
export default function NewShop() {
  const [f, setF] = useState({ shop_name: '', owner_name: '' })
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr('')
    const { error } = await supabaseBrowser().rpc('eb_create_shop', { p: { ...f, business_type: 'jewellery' } })
    if (error) { setErr(error.message); setBusy(false); return }
    window.location.href = '/rates'
  }
  return (
    <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center' }}>
      <form onSubmit={submit} className="card" style={{ width: 440 }}>
        <h1>Create your shop</h1>
        <p className="sub">Your login is not part of any shop yet. Create one and you become its Owner. If you work for a shop, ask its owner to add you instead.</p>
        {err && <div className="banner err">{err}</div>}
        <label className="f" htmlFor="s">Shop name</label>
        <input id="s" className="in" value={f.shop_name} onChange={(e) => setF({ ...f, shop_name: e.target.value })} required maxLength={80} />
        <label className="f" htmlFor="n">Your name (shown on bills and in the activity log)</label>
        <input id="n" className="in" value={f.owner_name} onChange={(e) => setF({ ...f, owner_name: e.target.value })} required maxLength={60} />
        <button className="btn pri" style={{ marginTop: 16 }} disabled={busy}>Create shop</button>
      </form>
    </div>
  )
}
