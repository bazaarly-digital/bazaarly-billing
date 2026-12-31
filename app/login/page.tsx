'use client'
import { useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { Suspense } from 'react'
import { supabaseBrowser } from '@/lib/supabase-browser'

function LoginForm() {
  const params = useSearchParams()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(params.get('e') === 'not-staff' ? 'This login is not set up for Ease Bill. Ask the owner to add you.' : '')

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr('')
    const sb = supabaseBrowser()
    await sb.auth.signOut()
    const { error } = await sb.auth.signInWithPassword({ email: email.trim(), password })
    if (error) { setErr('Wrong email or password.'); setBusy(false); return }
    window.location.href = '/rates'
  }

  return (
    <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', background: 'var(--teal)' }}>
      <form onSubmit={submit} className="card" style={{ width: 380 }}>
        <div className="logo" style={{ color: 'var(--teal)', marginBottom: 6 }}><i style={{ background: 'var(--goldbg)' }}>e</i>Ease Bill</div>
        <p className="sub">{process.env.NEXT_PUBLIC_SHOP_NAME || 'Sign in to billing'}</p>
        {err && <div className="banner err">{err}</div>}
        <label className="f" htmlFor="email">Email</label>
        <input id="email" className="in" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <label className="f" htmlFor="pw">Password</label>
        <input id="pw" className="in" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        <button className="btn pri" style={{ width: '100%', marginTop: 18 }} disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
      </form>
    </div>
  )
}
export default function Login() { return <Suspense><LoginForm /></Suspense> }
