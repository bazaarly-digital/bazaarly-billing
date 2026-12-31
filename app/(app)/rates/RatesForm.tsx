'use client'
import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { supabaseBrowser } from '@/lib/supabase-browser'
import { inr, purityName } from '@/lib/format'
import type { Purity, Rate } from '@/lib/rates'
import type { Role } from '@/lib/staff'

type Props = { today: string; purities: Purity[]; rates: Rate[]; todayRates: Rate[]; missing: Purity[]; role: Role; noAccess: boolean; branchOwn: boolean; branchName: string | null; multiBranch: boolean }

const DOT: Record<string, string> = { gold: '#d4a017', silver: '#a9b4b8', platinum: '#8b9aa3' }

export default function RatesForm({ today, purities, rates, todayRates, missing, role, noAccess, branchOwn, branchName, multiBranch }: Props) {
  const [branchOnly, setBranchOnly] = useState(branchOwn)
  const router = useRouter()
  const canEdit = role === 'owner' || role === 'manager'
  const prevByPurity = useMemo(() => {
    const m: Record<string, Rate | undefined> = {}
    for (const p of purities) m[p.id] = rates.find((r) => r.purity_id === p.id && r.rate_date < today)
    return m
  }, [purities, rates, today])

  const initial: Record<string, string> = {}
  for (const p of purities) {
    const t = todayRates.find((r) => r.purity_id === p.id)
    initial[p.id] = t ? String(t.rate_per_g) : ''
  }
  const [vals, setVals] = useState(initial)
  const [fill, setFill] = useState<Record<string, boolean>>(Object.fromEntries(purities.map((p) => [p.id, p.fill_from_base && !todayRates.some((r) => r.purity_id === p.id)])))
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(noAccess ? { kind: 'err', text: 'You do not have access to that page.' } : null)
  const [busy, setBusy] = useState(false)

  const baseOf = (metal: string) => purities.find((p) => p.metal === metal && p.is_base)
  const suggest = (p: Purity, v: Record<string, string>) => {
    const b = baseOf(p.metal); const bv = b ? Number(v[b.id]) : 0
    return bv > 0 ? { exact: (bv * p.fineness_pct) / 100, rounded: Math.round((bv * p.fineness_pct) / 100) } : null
  }

  function setVal(id: string, value: string) {
    const clean = value.replace(/[^0-9.]/g, '')
    const next = { ...vals, [id]: clean }
    const changed = purities.find((p) => p.id === id)
    if (changed?.is_base) for (const p of purities) {
      if (p.metal === changed.metal && fill[p.id]) { const s = suggest(p, next); next[p.id] = s ? String(s.rounded) : '' }
    }
    setVals(next)
  }

  function copyYesterday() {
    const next = { ...vals }
    for (const p of purities) { const y = prevByPurity[p.id]; if (y) next[p.id] = String(y.rate_per_g) }
    setVals(next)
  }

  async function save() {
    setBusy(true); setMsg(null)
    const list = purities.filter((p) => vals[p.id] !== '').map((p) => ({ purity_id: p.id, rate: Number(vals[p.id]) }))
    if (list.some((x) => !(x.rate > 0))) { setMsg({ kind: 'err', text: 'Every rate must be more than 0.' }); setBusy(false); return }
    const { data, error } = await supabaseBrowser().rpc('eb_save_rates', { p_rates: list, p_branch_only: multiBranch && branchOnly })
    setBusy(false)
    if (error) { setMsg({ kind: 'err', text: error.message }); return }
    setMsg({ kind: 'ok', text: data ? `Saved ${data} rate${data === 1 ? '' : 's'} for today.` : 'No changes to save.' })
    router.refresh()
  }

  const dateLabel = new Date(today + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
  const p22 = purities.find((p) => p.code === '22K'); const p24 = purities.find((p) => p.code === '24K')
  const days = Array.from(new Set(rates.map((r) => r.rate_date))).slice(0, 7)
  const series = p22 ? rates.filter((r) => r.purity_id === p22.id).slice(0, 7).reverse() : []

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 380px', gap: 24 }}>
      <section>
        {missing.length > 0 && <div className="banner warn">☀ <span><b>Set today&apos;s rates to start billing.</b> Not set yet: {missing.map(purityName).join(', ')}. Gold and silver pieces can&apos;t be billed until today&apos;s rate is saved. Fixed-price (MRP) items can still be billed.</span></div>}
        {msg && <div className={`banner ${msg.kind}`} role="status">{msg.text}</div>}
        <h1>Today&apos;s rates · {dateLabel}</h1>
        <p className="sub">Rate per gram, before GST.{canEdit ? ' Type the 24K rate and 22K / 18K fill in from purity, or type each one yourself.' : ' Only the owner or a manager can change rates.'}</p>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }} className="num">
          {purities.map((p) => {
            const y = prevByPurity[p.id]; const v = Number(vals[p.id]); const diff = y && v > 0 ? v - y.rate_per_g : null
            const s = suggest(p, vals)
            return (
              <div key={p.id} className="card">
                <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                  <span style={{ width: 12, height: 12, borderRadius: 6, background: DOT[p.metal] }} />
                  <div><b style={{ fontSize: 16 }}>{purityName(p)}</b><div style={{ color: 'var(--muted)', fontSize: 12.5 }}>{p.label}</div></div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', border: '2px solid var(--line)', borderRadius: 12, padding: '8px 14px', marginTop: 14 }}>
                  <span style={{ color: 'var(--muted)', fontSize: 18, marginRight: 6 }}>₹</span>
                  <input aria-label={`${purityName(p)} rate per gram`} inputMode="decimal" disabled={!canEdit} value={vals[p.id]} onChange={(e) => setVal(p.id, e.target.value)}
                    placeholder="not set" style={{ border: 0, outline: 0, font: '700 26px Inter', width: '100%', minWidth: 0, background: 'transparent', color: 'var(--ink)' }} />
                  <span style={{ color: 'var(--muted)', fontSize: 13, whiteSpace: 'nowrap', flexShrink: 0 }}>/ g</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 10, fontSize: 12.5, color: 'var(--muted)' }}>
                  <span>{y ? `Last set ${inr(y.rate_per_g)} (${y.rate_date.slice(8)}/${y.rate_date.slice(5, 7)})` : 'No earlier rate'}</span>
                  {diff !== null && diff !== 0 && <span style={{ color: diff > 0 ? 'var(--green)' : 'var(--maroon)', fontWeight: 600 }}>{diff > 0 ? '▲' : '▼'} {inr(Math.abs(diff))}</span>}
                </div>
                {canEdit && p.fill_from_base && (
                  <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 10, fontSize: 12.5, color: 'var(--teal)', cursor: 'pointer' }}>
                    <input type="checkbox" checked={!!fill[p.id]} onChange={(e) => { setFill({ ...fill, [p.id]: e.target.checked }); if (e.target.checked && s) setVals({ ...vals, [p.id]: String(s.rounded) }) }} />
                    Fill from {baseOf(p.metal)?.code} × {p.fineness_pct}%{s ? ` (${inr(s.exact, 2)} → ${inr(s.rounded)})` : ''}
                  </label>
                )}
              </div>
            )
          })}
          {role === 'owner' && <AddPurity onAdded={() => router.refresh()} />}
        </div>
        {canEdit && multiBranch && branchName && <div className="card" style={{ marginTop: 18, padding: 12, display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
          <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={branchOnly} onChange={(e) => setBranchOnly(e.target.checked)} /> Only for <b>{branchName}</b> today (other branches keep the shop&apos;s rate)</label>
          {branchOwn && <button className="btn" type="button" disabled={busy} onClick={async () => { setBusy(true); const { error } = await supabaseBrowser().rpc('eb_clear_branch_rates'); setBusy(false); if (error) setMsg({ kind: 'err', text: error.message }); else { setBranchOnly(false); setMsg({ kind: 'ok', text: `${branchName} now uses the shop's rate.` }); router.refresh() } }}>Use the shop&apos;s rate</button>}
        </div>}
        {branchOwn && <p style={{ fontSize: 12.5, color: 'var(--muted)', marginTop: 8 }}>These are {branchName}&apos;s own rates for today.</p>}
        {canEdit && <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 18 }}>
          <button className="btn" onClick={copyYesterday} type="button">Copy last rates</button>
          <button className="btn pri" onClick={save} disabled={busy} type="button">{busy ? 'Saving…' : "Save today's rates"}</button>
        </div>}
      </section>
      <aside>
        <div className="card num">
          <b style={{ fontSize: 15 }}>Gold 22K · last 7 days</b>
          {series.length > 1 && <Spark values={series.map((r) => r.rate_per_g)} />}
          <table className="t" style={{ marginTop: 10 }}>
            <thead><tr><th>Date</th><th>22K</th><th>24K</th><th>Set by</th></tr></thead>
            <tbody>{days.map((d) => {
              const a = rates.find((r) => r.rate_date === d && r.purity_id === p22?.id)
              const b = rates.find((r) => r.rate_date === d && r.purity_id === p24?.id)
              const who = a ?? b
              return <tr key={d}><td>{d.slice(8)}/{d.slice(5, 7)}</td><td>{a ? inr(a.rate_per_g) : '—'}</td><td>{b ? inr(b.rate_per_g) : '—'}</td>
                <td>{who?.set_by_name ?? '—'} {who && new Date(who.set_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' })}</td></tr>
            })}{days.length === 0 && <tr><td colSpan={4} style={{ color: 'var(--muted)' }}>No rates saved yet.</td></tr>}</tbody>
          </table>
        </div>
        <div className="card" style={{ marginTop: 14, fontSize: 13, color: 'var(--muted)', lineHeight: 1.55 }}>
          <b style={{ color: 'var(--ink)' }}>Who can change rates:</b> Owner and Manager. Every change is saved in the activity log with the time, the person, and the old and new rate.
        </div>
      </aside>
    </div>
  )
}

function Spark({ values }: { values: number[] }) {
  const min = Math.min(...values), max = Math.max(...values), span = max - min || 1
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * 330 + 5},${60 - ((v - min) / span) * 50}`).join(' ')
  return <svg viewBox="0 0 340 70" width="100%" height="70" style={{ marginTop: 8 }} aria-hidden><polyline fill="none" stroke="#0e5e63" strokeWidth="2.5" points={pts} /></svg>
}

function AddPurity({ onAdded }: { onAdded: () => void }) {
  const [open, setOpen] = useState(false)
  const [f, setF] = useState({ metal: 'silver', code: '', label: '', fineness: '' })
  const [err, setErr] = useState('')
  if (!open) return <button type="button" className="card" onClick={() => setOpen(true)} style={{ borderStyle: 'dashed', color: 'var(--teal)', font: '600 14px Inter', cursor: 'pointer', minHeight: 150 }}>+ Add a purity</button>
  async function add() {
    setErr('')
    const { error } = await supabaseBrowser().rpc('eb_add_purity', { p_metal: f.metal, p_code: f.code, p_label: f.label, p_fineness: Number(f.fineness) })
    if (error) { setErr(error.message.includes('duplicate') ? 'That purity code already exists.' : error.message); return }
    setOpen(false); onAdded()
  }
  return (
    <div className="card">
      <b>Add a purity</b>
      {err && <div className="banner err" style={{ marginTop: 8, marginBottom: 0 }}>{err}</div>}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
        <div><label className="f">Metal</label><select className="in" value={f.metal} onChange={(e) => setF({ ...f, metal: e.target.value })}><option value="gold">Gold</option><option value="silver">Silver</option><option value="platinum">Platinum</option></select></div>
        <div><label className="f">Code</label><input className="in" placeholder="SLV" maxLength={12} value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} /></div>
        <div><label className="f">Fineness %</label><input className="in" inputMode="decimal" placeholder="80" value={f.fineness} onChange={(e) => setF({ ...f, fineness: e.target.value })} /></div>
        <div><label className="f">Note</label><input className="in" placeholder="own purity" value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} /></div>
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 12 }}><button type="button" className="btn" onClick={() => setOpen(false)}>Cancel</button><button type="button" className="btn pri" onClick={add} disabled={!f.code || !(Number(f.fineness) > 0)}>Add</button></div>
    </div>
  )
}
