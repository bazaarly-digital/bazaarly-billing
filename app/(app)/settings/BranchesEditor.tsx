'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { supabaseBrowser } from '@/lib/supabase-browser'
import { INDIAN_STATES } from '@/lib/money'

const EMPTY = { id: '', name: '', bill_prefix: '', address: '', phone: '', gstin: '', state_code: '', active: true }

// Branches of the shop (decision 109). Pro includes 2; the plan sets the limit.
export default function BranchesEditor({ branches, limit, shopPrefix }: { branches: any[]; limit: number; shopPrefix: string }) {
  const router = useRouter()
  const [f, setF] = useState<any>(null)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const active = branches.filter((b) => b.active).length
  const first = branches[0]?.id
  async function save() {
    setBusy(true); setMsg(null)
    const st = INDIAN_STATES.find(([c]) => c === f.state_code)
    const { error } = await supabaseBrowser().rpc('eb_save_branch', { p: { ...f, id: f.id || null, state_name: st?.[1] ?? '' } })
    setBusy(false)
    if (error) { setMsg({ ok: false, text: error.message.includes('gstin_check') ? 'GSTIN must be 15 characters, starting with the 2-digit state code.' : error.message }); return }
    setMsg({ ok: true, text: f.id ? 'Branch saved.' : `${f.name} added. Pick it in the top bar to set its stock and staff.` }); setF(null); router.refresh()
  }
  const inp = (k: string, label: string, ph = '', up = false) => <div><label className="f" htmlFor={`b-${k}`}>{label}</label>
    <input id={`b-${k}`} className="in" placeholder={ph} value={f[k] ?? ''} onChange={(e) => setF({ ...f, [k]: up ? e.target.value.toUpperCase() : e.target.value })} /></div>
  return (
    <div className="card" style={{ maxWidth: 860, marginTop: 14 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><b>Branches</b><span className="tag">{active} of {limit} on your plan</span>
        {active < limit ? <button type="button" className="btn" style={{ marginLeft: 'auto', padding: '6px 12px', fontSize: 13 }} onClick={() => { setMsg(null); setF({ ...EMPTY }) }}>+ Add branch</button>
          : <span style={{ marginLeft: 'auto', fontSize: 12.5, color: 'var(--muted)' }}>Need more branches? The Pro plan includes 2, and more can be added.</span>}</div>
      <p style={{ fontSize: 12.5, color: 'var(--muted)', marginTop: 6 }}>Customers, points, schemes, dues and old gold vouchers are shared by all branches. Stock, bills, bill numbers and day close belong to each branch. Empty details use the shop&apos;s.</p>
      {msg && <div className={`banner ${msg.ok ? 'ok' : 'err'}`} style={{ marginTop: 8 }} role="status">{msg.text}</div>}
      <table className="t" style={{ marginTop: 8 }}><thead><tr><th>Branch</th><th>Bill numbers</th><th>GSTIN</th><th>Status</th><th></th></tr></thead><tbody>
        {branches.map((b) => <tr key={b.id}><td><b>{b.name}</b><div style={{ fontSize: 12, color: 'var(--muted)' }}>{b.address ?? 'Shop address'}</div></td>
          <td className="num">{b.bill_prefix ?? shopPrefix}/…</td><td className="num">{b.gstin ?? 'Shop GSTIN'}</td>
          <td style={{ color: b.active ? 'var(--green)' : 'var(--maroon)' }}>{b.active ? 'Open' : 'Closed'}</td>
          <td style={{ textAlign: 'right' }}><button type="button" className="btn" style={{ padding: '4px 10px', fontSize: 12 }} onClick={() => { setMsg(null); setF({ ...EMPTY, ...Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v ?? ''])) }) }}>Edit</button></td></tr>)}
      </tbody></table>
      {f && <div style={{ background: 'var(--bg)', borderRadius: 12, padding: 14, marginTop: 10 }}>
        <b>{f.id ? `Edit ${f.name}` : 'New branch'}</b>
        <div className="grid2">{inp('name', 'Branch name', 'Tirupati')}{inp('bill_prefix', `Bill prefix${f.id === first ? ` (empty = ${shopPrefix})` : ''}`, 'TPT', true)}</div>
        {inp('address', 'Address (empty = shop address)')}
        <div className="grid3">{inp('phone', 'Phone')}{inp('gstin', 'GSTIN (needed if in another state)', '', true)}
          <div><label className="f" htmlFor="b-state">State</label><select id="b-state" className="in" value={f.state_code} onChange={(e) => setF({ ...f, state_code: e.target.value })}>
            <option value="">Same as shop</option>{INDIAN_STATES.map(([c, n]) => <option key={c} value={c}>{n}</option>)}</select></div></div>
        {f.id && f.id !== first && <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 10 }}><input type="checkbox" checked={!f.active} onChange={(e) => setF({ ...f, active: !e.target.checked })} /> Close this branch (only when it has no stock)</label>}
        <div style={{ display: 'flex', gap: 8, marginTop: 12 }}><button type="button" className="btn pri" disabled={busy} onClick={save}>Save branch</button><button type="button" className="btn" onClick={() => setF(null)}>Cancel</button></div>
      </div>}
    </div>
  )
}
