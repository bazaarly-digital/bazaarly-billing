'use client'
import { useState } from 'react'
import { supabaseBrowser } from '@/lib/supabase-browser'
import Link from 'next/link'
import { INDIAN_STATES } from '@/lib/money'
import { TERMS_VERSION } from '@/lib/legal'

// Signed in, but not part of any shop yet: start the 7-day free trial (decision 112)
export default function NewShop() {
  const [f, setF] = useState({ shop_name: '', owner_name: '', state_code: '' })
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [agree, setAgree] = useState(false)
  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!agree) { setErr('Please tick that you agree to the Terms of Service and Privacy Policy'); return }
    setBusy(true); setErr('')
    const st = INDIAN_STATES.find(([c]) => c === f.state_code)
    const { error } = await supabaseBrowser().rpc('eb_create_shop', { p: { ...f, state_name: st?.[1] ?? '', business_type: 'jewellery', terms_version: TERMS_VERSION } })
    if (error) { setErr(error.message); setBusy(false); return }
    window.location.href = '/rates'
  }
  return (
    <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 16 }}>
      <form onSubmit={submit} className="card" style={{ width: 460, maxWidth: '100%' }}>
        <h1>Start your free trial</h1>
        <p className="sub">7 days with every Pro feature, including a second branch. No card needed. If you work for a shop, don&apos;t fill this in: ask the owner to add you.</p>
        {err && <div className="banner err" role="alert">{err}</div>}
        <label className="f" htmlFor="s">Shop name</label>
        <input id="s" className="in" value={f.shop_name} onChange={(e) => setF({ ...f, shop_name: e.target.value })} required maxLength={80} placeholder="Lakshmi Jewellers" />
        <label className="f" htmlFor="n">Your name (shown in the activity log)</label>
        <input id="n" className="in" value={f.owner_name} onChange={(e) => setF({ ...f, owner_name: e.target.value })} required maxLength={60} />
        <label className="f" htmlFor="st">State (for GST on bills)</label>
        <select id="st" className="in" value={f.state_code} onChange={(e) => setF({ ...f, state_code: e.target.value })} required>
          <option value="">Choose…</option>{INDIAN_STATES.map(([c, n]) => <option key={c} value={c}>{n}</option>)}</select>
        <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 14, marginTop: 14 }}>
          <input id="agree" type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} style={{ marginTop: 4 }} />
          <span>I agree to the <Link href="/terms" target="_blank">Terms of Service</Link>, <Link href="/privacy" target="_blank">Privacy Policy</Link> and <Link href="/refunds" target="_blank">Refund Policy</Link> for my shop.</span>
        </label>
        <button className="btn pri" style={{ marginTop: 16, width: '100%' }} disabled={busy}>{busy ? 'Setting up…' : 'Start free trial'}</button>
        <p style={{ fontSize: 12.5, color: 'var(--muted)', marginTop: 10 }}>Then: set today&apos;s gold rate, add your GSTIN in Settings, and make your first bill.</p>
      </form>
    </div>
  )
}
