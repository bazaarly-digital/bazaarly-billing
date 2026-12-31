'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useRpc } from '@/lib/useRpc'
import { INDIAN_STATES } from '@/lib/money'

const KEYS = ['phone', 'name', 'address', 'pan', 'gstin', 'state_code', 'birthday', 'notes'] as const
export default function CustomerForm({ c }: { c?: any }) {
  const router = useRouter()
  const { run, busy, err, ok } = useRpc()
  const [f, setF] = useState<Record<string, string>>(Object.fromEntries(KEYS.map((k) => [k, c?.[k] ?? ''])))
  const set = (k: string, v: string) => setF({ ...f, [k]: v })
  async function save(e: React.FormEvent) {
    e.preventDefault()
    const id = await run<string>('eb_save_customer', { p: { ...f, id: c?.id ?? '' } }, 'Saved.')
    if (id && !c) router.push(`/customers/${id}`)
  }
  const inp = (k: string, label: string, extra: any = {}) => <div><label className="f" htmlFor={`c-${k}`}>{label}</label>
    <input id={`c-${k}`} className="in" value={f[k]} onChange={(e) => set(k, extra.up ? e.target.value.toUpperCase() : extra.digits ? e.target.value.replace(/\D/g, '') : e.target.value)} {...(extra.type ? { type: extra.type } : {})} maxLength={extra.max} /></div>
  return (
    <form onSubmit={save} className="card">
      {err && <div className="banner err">{err}</div>}{ok && <div className="banner ok">{ok}</div>}
      <div className="grid2">{inp('phone', 'Mobile', { digits: true, max: 10 })}{inp('name', 'Name')}</div>
      {inp('address', 'Address')}
      <div className="grid3">{inp('pan', 'PAN', { up: true, max: 10 })}{inp('gstin', 'GSTIN (business buyer)', { up: true, max: 15 })}
        <div><label className="f" htmlFor="c-st">State</label><select id="c-st" className="in" value={f.state_code} onChange={(e) => set('state_code', e.target.value)}>
          <option value="">Same as shop</option>{INDIAN_STATES.map(([code, n]) => <option key={code} value={code}>{code} · {n}</option>)}</select></div></div>
      <div className="grid2">{inp('birthday', 'Birthday', { type: 'date' })}{inp('notes', 'Notes')}</div>
      <button className="btn pri" disabled={busy} style={{ marginTop: 14 }}>{c ? 'Save changes' : 'Add customer'}</button>
    </form>
  )
}
