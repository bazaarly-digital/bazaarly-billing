'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { supabaseBrowser } from '@/lib/supabase-browser'
import type { Access } from '@/lib/access'

const time = (x: string) => new Date(x).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })

// While the owner lets Bazaarly help: everyone in the shop sees it, the owner can stop it,
// and Bazaarly support sees what it is allowed to do (decision 118)
export default function HelpBanner({ a, owner }: { a: Access | null; owner: boolean }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  if (!a?.help_until) return null
  if (a.is_support) return (
    <div className="banner" role="status" style={{ margin: '12px 32px 0', background: '#e8f1f1', borderColor: '#0f5e63' }}>
      <span><b>You are signed in as Bazaarly support</b> until {time(a.help_until)}. {a.help_can_edit ? 'The owner allowed changes; everything you do is in the activity log.' : 'View only: the owner has not allowed changes.'}</span>
    </div>)
  const stop = async () => {
    setBusy(true)
    const { error } = await supabaseBrowser().rpc('eb_stop_help')
    setBusy(false)
    if (error) alert(error.message); else router.refresh()
  }
  return (
    <div className="banner warn" role="status" style={{ margin: '12px 32px 0' }}>
      <span><b>Bazaarly can help in your shop until {time(a.help_until)}</b> ({a.help_can_edit ? 'can make changes' : 'view only'}). Everything they do is in the activity log.</span>
      {owner && <button type="button" className="btn" disabled={busy} onClick={stop} style={{ marginLeft: 'auto' }}>Stop now</button>}
    </div>)
}
