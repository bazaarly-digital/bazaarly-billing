'use client'
import { useState } from 'react'
import { useRpc } from '@/lib/useRpc'
import { rs } from '@/lib/money'

const NOTES = ['500', '200', '100', '50', '20', '10'] as const

export function CashOut() {
  const { run, busy, err } = useRpc()
  const [amt, setAmt] = useState('')
  const [why, setWhy] = useState('')
  const QUICK = ['Bank deposit', 'Tea & snacks', 'Transport', 'Owner took cash', 'Refund to customer']
  return (
    <div style={{ background: 'var(--bg)', borderRadius: 12, padding: 12, marginTop: 10 }}>
      {err && <div className="banner err" style={{ marginBottom: 8 }}>{err}</div>}
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>{QUICK.map((q) => <button key={q} className="btn" style={{ padding: '4px 10px', fontSize: 12 }} onClick={() => setWhy(q)}>{q}</button>)}</div>
      <div style={{ display: 'flex', gap: 8 }}>
        <input className="in" aria-label="Cash out amount" placeholder="₹" inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value.replace(/[^0-9.]/g, ''))} style={{ width: 120 }} />
        <input className="in" aria-label="Cash out reason" placeholder="What was it for?" value={why} onChange={(e) => setWhy(e.target.value)} />
        <button className="btn pri" disabled={busy} onClick={async () => { if (await run('eb_add_cash_out', { p_amount: Number(amt), p_reason: why })) { setAmt(''); setWhy('') } }}>Add</button>
      </div>
    </div>
  )
}

export function CancelCashOut({ id }: { id: number }) {
  const { run, busy, err } = useRpc()
  return <button className="btn" title={err} style={{ padding: '3px 8px', fontSize: 12 }} disabled={busy}
    onClick={() => { const r = window.prompt('Why cancel this cash-out entry?'); if (r) run('eb_cancel_cash_out', { p_id: id, p_reason: r }) }}>Cancel</button>
}

export function CloseDay({ date, expected }: { date: string; expected: number }) {
  const { run, busy, err } = useRpc()
  const [n, setN] = useState<Record<string, string>>({})
  const [coins, setCoins] = useState('')
  const [left, setLeft] = useState('')
  const [note, setNote] = useState('')
  const counted = NOTES.reduce((a, k) => a + Number(k) * Number(n[k] || 0), 0) + Number(coins || 0)
  const diff = Math.round((counted - expected) * 100) / 100
  const started = NOTES.some((k) => n[k]) || coins !== ''
  return (
    <div className="card num"><b>Count the cash and close the day</b>
      {err && <div className="banner err" style={{ marginTop: 8 }} role="alert">{err}</div>}
      <table style={{ width: '100%', marginTop: 8 }}><tbody>
        {NOTES.map((k) => <tr key={k}><td style={{ padding: '3px 0', width: 70 }}>₹{k} ×</td>
          <td><input className="in" aria-label={`Notes of ${k}`} inputMode="numeric" value={n[k] ?? ''} onChange={(e) => setN({ ...n, [k]: e.target.value.replace(/\D/g, '') })} style={{ padding: '6px 10px', width: 110 }} /></td>
          <td style={{ textAlign: 'right' }}>₹{rs(Number(k) * Number(n[k] || 0), 0)}</td></tr>)}
        <tr><td style={{ padding: '3px 0' }}>Coins ₹</td><td><input className="in" aria-label="Coins total" inputMode="decimal" value={coins} onChange={(e) => setCoins(e.target.value.replace(/[^0-9.]/g, ''))} style={{ padding: '6px 10px', width: 110 }} /></td><td></td></tr>
        <tr><td colSpan={2} style={{ paddingTop: 8, fontWeight: 700 }}>Counted</td><td style={{ textAlign: 'right', fontWeight: 700, paddingTop: 8 }} data-testid="counted">₹{rs(counted)}</td></tr>
      </tbody></table>
      {started && <div style={{ marginTop: 8, fontWeight: 700, color: diff === 0 ? 'var(--green)' : 'var(--maroon)' }} data-testid="diff">{diff === 0 ? 'Matches the drawer' : `${diff < 0 ? 'Short' : 'Over'} by ₹${rs(Math.abs(diff))}`}</div>}
      <label className="f" htmlFor="dc-left">Leave in the drawer for tomorrow (₹)</label>
      <input id="dc-left" className="in" inputMode="decimal" placeholder={rs(counted, 0)} value={left} onChange={(e) => setLeft(e.target.value.replace(/[^0-9.]/g, ''))} />
      <p style={{ fontSize: 12.5, color: 'var(--muted)', marginTop: 4 }}>The rest goes to the locker or bank.</p>
      <label className="f" htmlFor="dc-note">Note {diff !== 0 && started && '(needed: say why it does not match)'}</label>
      <input id="dc-note" className="in" value={note} onChange={(e) => setNote(e.target.value)} />
      <button className="btn pri" style={{ marginTop: 12 }} disabled={busy || !started}
        onClick={() => run('eb_close_day', { p: { date, notes_count: { ...Object.fromEntries(NOTES.map((k) => [k, Number(n[k] || 0)])), coins: Number(coins || 0) }, left_in_drawer: left === '' ? counted : Number(left), note } })}>Close the day</button>
    </div>
  )
}

export function Reopen({ date }: { date: string }) {
  const { run, busy, err } = useRpc()
  const [why, setWhy] = useState('')
  return (
    <div className="card"><b>Reopen this day</b>
      <p className="sub" style={{ margin: '4px 0 0' }}>To count again after a correction. The first close stays on record.</p>
      {err && <div className="banner err" style={{ marginTop: 8 }}>{err}</div>}
      <input className="in" aria-label="Reopen reason" placeholder="Reason" value={why} onChange={(e) => setWhy(e.target.value)} style={{ marginTop: 8 }} />
      <button className="btn" style={{ marginTop: 8 }} disabled={busy || why.trim().length < 3} onClick={() => run('eb_reopen_day', { p_date: date, p_reason: why })}>Reopen</button>
    </div>
  )
}
