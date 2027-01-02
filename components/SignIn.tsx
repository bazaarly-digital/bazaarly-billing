'use client'
import { useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { supabaseBrowser } from '@/lib/supabase-browser'
import { toMobile } from '@/lib/phone'
import { LegalLinks } from '@/components/Legal'

// Owners sign in (and sign up) with their mobile number and an OTP. Staff sign in with the
// mobile number and password the owner gave them; older email logins also work there (decision 112).
export default function SignIn({ signup = false }: { signup?: boolean }) {
  const params = useSearchParams()
  const [mode, setMode] = useState<'otp' | 'password'>(params.get('with') === 'password' ? 'password' : 'otp')
  const [mobile, setMobile] = useState('')
  const [code, setCode] = useState('')
  const [sentTo, setSentTo] = useState<string | null>(null)
  const [login, setLogin] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(params.get('e') === 'not-staff' ? 'This login is not set up for Ease Bill. Ask the owner to add you.' : '')
  const [info, setInfo] = useState('')

  async function sendCode(e?: React.FormEvent) {
    e?.preventDefault(); setErr(''); setInfo('')
    const phone = toMobile(mobile)
    if (!phone) { setErr('Enter a 10-digit Indian mobile number.'); return }
    setBusy(true)
    const sb = supabaseBrowser(); await sb.auth.signOut()
    const { error } = await sb.auth.signInWithOtp({ phone, options: { shouldCreateUser: true } })
    setBusy(false)
    if (error) { setErr(/rate|seconds/i.test(error.message) ? 'Please wait a minute before asking for another code.' : 'Could not send the code. Please try again in a minute.'); return }
    setSentTo(phone); setCode(''); setInfo(`We sent a 6-digit code by SMS to ${phone.slice(3, 8)} ${phone.slice(8)}.`)
  }
  async function checkCode(e: React.FormEvent) {
    e.preventDefault(); setErr('')
    if (!/^\d{6}$/.test(code)) { setErr('Enter the 6-digit code.'); return }
    setBusy(true)
    const { error } = await supabaseBrowser().auth.verifyOtp({ phone: sentTo!, token: code, type: 'sms' })
    if (error) { setErr('That code is wrong or has expired. Check it, or ask for a new code.'); setBusy(false); return }
    window.location.href = '/rates'   // no shop yet: goes on to "Start your free trial"
  }
  async function withPassword(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr('')
    const sb = supabaseBrowser(); await sb.auth.signOut()
    const phone = toMobile(login)
    const { error } = phone ? await sb.auth.signInWithPassword({ phone, password }) : await sb.auth.signInWithPassword({ email: login.trim(), password })
    if (error) { setErr('Wrong mobile number or password.'); setBusy(false); return }
    window.location.href = '/rates'
  }

  const link = (to: 'otp' | 'password', text: string) =>
    <button type="button" className="linkbtn" onClick={() => { setMode(to); setErr(''); setInfo('') }} style={{ background: 'none', border: 0, color: 'var(--teal)', textDecoration: 'underline', cursor: 'pointer', padding: 0, fontSize: 13.5 }}>{text}</button>
  return (
    <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', background: 'var(--teal)', padding: 16 }}>
      <div className="card" style={{ width: 400, maxWidth: '100%' }}>
        <div className="logo" style={{ color: 'var(--teal)', marginBottom: 6 }}><i style={{ background: 'var(--goldbg)' }}>e</i>Ease Bill</div>
        {mode === 'otp' ? <>
          <h1 style={{ fontSize: 22, marginBottom: 4 }}>{signup ? 'Start your 7-day free trial' : 'Sign in or start a free trial'}</h1>
          <p className="sub">{signup ? 'Jewellery billing with GST bills, stock, old gold, schemes and branches. Every Pro feature, free for 7 days. No card needed.' : 'Shop owners: sign in with your mobile number. New here? The same steps start your 7-day free trial.'}</p>
          {err && <div className="banner err" role="alert">{err}</div>}
          {info && <div className="banner ok" role="status">{info}</div>}
          {!sentTo ? <form onSubmit={sendCode}>
            <label className="f" htmlFor="mobile">Mobile number</label>
            <div style={{ display: 'flex', gap: 8 }}><span className="in" style={{ width: 64, flex: 'none', background: 'var(--bg)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>+91</span>
              <input id="mobile" className="in num" inputMode="numeric" autoComplete="tel-national" placeholder="98765 43210" value={mobile} onChange={(e) => setMobile(e.target.value)} required /></div>
            <button className="btn pri" style={{ width: '100%', marginTop: 18 }} disabled={busy}>{busy ? 'Sending…' : 'Send code'}</button>
          </form> : <form onSubmit={checkCode}>
            <label className="f" htmlFor="otp">6-digit code</label>
            <input id="otp" className="in num" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} autoFocus required />
            <button className="btn pri" style={{ width: '100%', marginTop: 18 }} disabled={busy}>{busy ? 'Checking…' : 'Continue'}</button>
            <p style={{ fontSize: 13.5, marginTop: 12, display: 'flex', gap: 14 }}>{link('otp', 'Change number')}<button type="button" onClick={() => sendCode()} disabled={busy} style={{ background: 'none', border: 0, color: 'var(--teal)', textDecoration: 'underline', cursor: 'pointer', padding: 0, fontSize: 13.5 }}>Send the code again</button></p>
          </form>}
          <p style={{ fontSize: 13.5, marginTop: 16, color: 'var(--muted)' }}>Staff of a shop? {link('password', 'Sign in with password')}</p>
        </> : <form onSubmit={withPassword}>
          <h1 style={{ fontSize: 22, marginBottom: 4 }}>Staff sign in</h1>
          <p className="sub">Use the mobile number and password the shop owner gave you.</p>
          {err && <div className="banner err" role="alert">{err}</div>}
          <label className="f" htmlFor="email">Mobile number (or email)</label>
          <input id="email" className="in" autoComplete="username" value={login} onChange={(e) => setLogin(e.target.value)} required />
          <label className="f" htmlFor="pw">Password</label>
          <input id="pw" className="in" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          <button className="btn pri" style={{ width: '100%', marginTop: 18 }} disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
          <p style={{ fontSize: 13.5, marginTop: 16, color: 'var(--muted)' }}>Shop owner? {link('otp', 'Sign in with an OTP')}. Forgot your password? Ask the owner to set a new one.</p>
        </form>}
        <LegalLinks />
      </div>
    </div>
  )
}
