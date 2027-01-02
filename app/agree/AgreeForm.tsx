'use client'
import { useState } from 'react'
import Link from 'next/link'
import { supabaseBrowser } from '@/lib/supabase-browser'

export default function AgreeForm({ version }: { version: string }) {
  const [tick, setTick] = useState(false)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  async function go() {
    setBusy(true); setErr('')
    const { error } = await supabaseBrowser().rpc('eb_accept_terms', { p_version: version })
    if (error) { setErr(error.message); setBusy(false); return }
    window.location.href = '/rates'
  }
  return <>
    {err && <div className="banner err" role="alert">{err}</div>}
    <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 14.5, margin: '12px 0' }}>
      <input id="agree" type="checkbox" checked={tick} onChange={(e) => setTick(e.target.checked)} style={{ marginTop: 4 }} />
      <span>I have read and agree to the <Link href="/terms" target="_blank">Terms of Service</Link>, <Link href="/privacy" target="_blank">Privacy Policy</Link> and <Link href="/refunds" target="_blank">Refund Policy</Link> for my shop.</span>
    </label>
    <button type="button" className="btn pri" style={{ width: '100%' }} disabled={!tick || busy} onClick={go}>{busy ? 'Saving…' : 'Agree and continue'}</button>
  </>
}
