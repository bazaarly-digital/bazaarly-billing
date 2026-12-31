import Link from 'next/link'
import { requireStaff } from '@/lib/staff'
import { todayIST } from '@/lib/rates'
import { rs } from '@/lib/money'
import { buildReport, ranges, REPORTS, type Kind, type Col } from '@/lib/reports'
import PrintButton from './PrintButton'

export const dynamic = 'force-dynamic'
const okDate = (s?: string) => /^\d{4}-\d{2}-\d{2}$/.test(s ?? '')

function Table({ cols, rows, total }: { cols: Col[]; rows: Record<string, any>[]; total?: Record<string, any> }) {
  const cell = (c: Col, v: any) => (c.num && v !== '' && v != null ? (c.dp === 0 ? String(v) : c.dp === 3 ? Number(v).toFixed(3) : rs(v)) : v ?? '')
  return <table className="t num"><thead><tr>{cols.map((c) => <th key={c.key} style={c.num ? { textAlign: 'right' } : {}}>{c.label}</th>)}</tr></thead>
    <tbody>{rows.map((r, i) => <tr key={i}>{cols.map((c) => <td key={c.key} style={c.num ? { textAlign: 'right' } : {}}>{cell(c, r[c.key])}</td>)}</tr>)}
      {!rows.length && <tr><td colSpan={cols.length} style={{ color: 'var(--muted)' }}>Nothing in these dates.</td></tr>}
      {total && rows.length > 0 && <tr style={{ fontWeight: 700, background: 'var(--bg)' }}>{cols.map((c) => <td key={c.key} style={c.num ? { textAlign: 'right' } : {}}>{cell(c, total[c.key])}</td>)}</tr>}</tbody></table>
}

export default async function Reports({ searchParams }: { searchParams: { r?: string; from?: string; to?: string } }) {
  await requireStaff(['owner', 'manager'])
  const today = todayIST()
  const kind = (REPORTS.some(([k]) => k === searchParams.r) ? searchParams.r : 'daily') as Kind
  const R = ranges(today)
  const from = okDate(searchParams.from) ? searchParams.from! : R[3][1]
  const to = okDate(searchParams.to) ? searchParams.to! : today
  const rep = await buildReport(kind, from, to)
  const q = (k: string, f = from, t = to) => `/reports?r=${k}&from=${f}&to=${t}`
  return (
    <div className="report">
      <style>{`@media print { header.top, nav.tabs, .noprint { display: none !important } main.page { padding: 0 } .card { border: 0; padding: 0 } }`}</style>
      <h1>Reports</h1>
      <div className="subtabs noprint" style={{ marginTop: 10 }}>{REPORTS.map(([k, l]) => <Link key={k} href={q(k)} className={k === kind ? 'on' : ''}>{l}</Link>)}</div>
      <div className="card noprint" style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', padding: 12, marginBottom: 14 }}>
        {R.map(([l, f, t]) => <Link key={l} href={q(kind, f, t)} className="btn" style={{ padding: '6px 12px', fontSize: 13, ...(f === from && t === to ? { borderColor: 'var(--teal)', color: 'var(--teal)' } : {}) }}>{l}</Link>)}
        <form style={{ display: 'flex', gap: 6, marginLeft: 'auto' }}><input type="hidden" name="r" value={kind} />
          <input className="in" type="date" name="from" defaultValue={from} aria-label="From" style={{ padding: '6px 8px' }} /><input className="in" type="date" name="to" defaultValue={to} aria-label="To" style={{ padding: '6px 8px' }} />
          <button className="btn">Show</button></form>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
        <b style={{ fontSize: 16 }}>{rep.title}</b><span style={{ color: 'var(--muted)' }}>{kind === 'stock' ? `as of now` : `${from} to ${to}`}</span>
        <span className="noprint" style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}><a className="btn" href={`/reports-csv?r=${kind}&from=${from}&to=${to}`}>Download for Excel</a><PrintButton /></span>
      </div>
      {rep.note && <p className="sub">{rep.note}</p>}
      <div className="card" style={{ overflowX: 'auto' }}><Table cols={rep.cols} rows={rep.rows} total={rep.total} /></div>
      {(rep.extra ?? []).map((e, i) => <div key={i} className="card" style={{ marginTop: 14, overflowX: 'auto' }}><b>{e.title}</b>{e.cols.length > 0 && <div style={{ marginTop: 6 }}><Table cols={e.cols} rows={e.rows} /></div>}</div>)}
    </div>
  )
}
