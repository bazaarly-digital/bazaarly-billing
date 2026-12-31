import Link from 'next/link'
import { requireStaff } from '@/lib/staff'
import { loadBranches } from '@/lib/branch'
import NeedBranch from '@/components/NeedBranch'
import { supabaseServer } from '@/lib/supabase-server'
import { todayIST } from '@/lib/rates'
import { rs } from '@/lib/money'
import { METHOD_LABEL } from '@/lib/customers'
import { CashOut, CancelCashOut, CloseDay, Reopen } from './Actions'

export const dynamic = 'force-dynamic'
const nice = (d: string) => new Date(d + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
const dt = (x: string) => new Date(x).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })

export default async function DayClose({ searchParams }: { searchParams: { d?: string } }) {
  const staff = await requireStaff()
  if (!(await loadBranches()).current) return <><h1>Day close</h1><NeedBranch what="count and close its day" /></>
  const today = todayIST()
  const day = /^\d{4}-\d{2}-\d{2}$/.test(searchParams.d ?? '') && searchParams.d! <= today ? searchParams.d! : today
  const sb = supabaseServer()
  const [{ data: sum, error }, { data: closes }, { data: outs }, { data: history }] = await Promise.all([
    sb.rpc('eb_day_summary', { p_date: day }),
    sb.from('eb_day_closes').select('*').eq('close_date', day).order('id', { ascending: false }),
    sb.from('eb_cash_out').select('*').eq('cash_date', day).order('id'),
    sb.from('eb_day_closes').select('close_date,difference,counted_cash,closed_by_name,reopened').eq('reopened', false).order('close_date', { ascending: false }).limit(14)])
  if (error || !sum) return <div className="banner err">{error?.message ?? 'Could not load the day'}</div>
  const live = (closes ?? []).find((c) => !c.reopened)
  const s = live ? live.summary : sum
  const changed = live && (Number(sum.sales) !== Number(live.summary.sales) || Number(sum.expected_cash) !== Number(live.expected_cash))
  const pay = s.payments ?? {}
  const Row = ({ k, v, sign, b }: { k: string; v: number; sign?: string; b?: boolean }) =>
    <tr><td style={{ padding: '6px 0', color: b ? 'var(--ink)' : 'var(--muted)', fontWeight: b ? 700 : 400, borderTop: b ? '1px solid var(--line)' : '' }}>{k}</td>
      <td style={{ textAlign: 'right', fontWeight: b ? 700 : 400, borderTop: b ? '1px solid var(--line)' : '' }}>{sign ?? ''}₹{rs(v)}</td></tr>
  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><h1>Day close</h1>
        {live ? <span className="tag gold">Closed</span> : <span className="tag">Open</span>}
        <form style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}><input className="in" type="date" name="d" max={today} defaultValue={day} aria-label="Day" /><button className="btn">Show</button></form></div>
      <p className="sub">{nice(day)}{s.first_bill && ` · bills ${s.first_bill} to ${s.last_bill}`}</p>
      {changed && <div className="banner warn">Something changed after this day was closed (a bill was made or deleted). The figures below are from the close; the owner or a manager can reopen the day and close it again.</div>}
      <div className="tiles num">
        <div className="tile"><span>Bills</span><b>{s.bills}</b></div>
        <div className="tile"><span>Sales</span><b>₹{rs(s.sales, 0)}</b></div>
        <div className="tile"><span>Average bill</span><b>₹{rs(s.average, 0)}</b></div>
        <div className="tile"><span>GST collected</span><b>₹{rs(s.gst, 0)}</b></div>
        <div className="tile"><span>Discounts</span><b>₹{rs(s.discount, 0)}</b></div>
        <div className="tile"><span>Deleted bills</span><b style={{ color: s.deleted ? 'var(--maroon)' : '' }}>{s.deleted}</b></div>
        <div className="tile"><span>Old gold bought</span><b>{Number(s.old_gold?.fine_g ?? 0).toFixed(3)} g</b> <span style={{ display: 'inline' }}>₹{rs(s.old_gold?.value ?? 0, 0)}</span></div>
      </div>
      <div className="grid2" style={{ alignItems: 'start' }}>
        <div className="card num"><b>How the bills were paid</b>
          <table style={{ width: '100%', marginTop: 6 }}><tbody>
            {Object.keys(pay).length ? Object.entries(pay).map(([m, v]) => <Row key={m} k={METHOD_LABEL[m] ?? m} v={Number(v)} />) : <tr><td style={{ color: 'var(--muted)' }}>No bills.</td></tr>}
          </tbody></table>
          {(Object.keys(s.dues_collected ?? {}).length > 0 || Object.keys(s.scheme_collected ?? {}).length > 0) && <><b style={{ display: 'block', marginTop: 12 }}>Other money in</b><table style={{ width: '100%', marginTop: 6 }}><tbody>
            {Object.entries(s.dues_collected ?? {}).map(([m, v]) => <Row key={'d' + m} k={`Dues collected · ${METHOD_LABEL[m]}`} v={Number(v)} />)}
            {Object.entries(s.scheme_collected ?? {}).map(([m, v]) => <Row key={'s' + m} k={`Scheme instalments · ${METHOD_LABEL[m]}`} v={Number(v)} />)}
          </tbody></table></>}
        </div>
        <div className="card num"><b>Cash in the drawer</b>
          <table style={{ width: '100%', marginTop: 6 }}><tbody>
            <Row k={`Left in drawer${s.opening_from ? ` at close of ${new Date(s.opening_from + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}` : ' (no earlier close)'}`} v={Number(s.opening)} />
            <Row k="+ Cash from bills" v={Number(s.cash_bills)} />
            {Number(s.cash_dues) > 0 && <Row k="+ Cash dues collected" v={Number(s.cash_dues)} />}
            {Number(s.cash_scheme) > 0 && <Row k="+ Cash scheme instalments" v={Number(s.cash_scheme)} />}
            {Number(s.cash_old_gold_paid) > 0 && <Row k="− Old gold paid out in cash" v={Number(s.cash_old_gold_paid)} sign="−" />}
            {Number(s.cash_out) > 0 && <Row k="− Cash out" v={Number(s.cash_out)} sign="−" />}
            <Row k="Should be in the drawer" v={Number(s.expected_cash)} b />
            {live && <><Row k="Counted" v={Number(live.counted_cash)} b />
              <tr><td style={{ padding: '6px 0', fontWeight: 700 }}>{Number(live.difference) === 0 ? 'Matches' : Number(live.difference) < 0 ? 'Short' : 'Over'}</td>
                <td style={{ textAlign: 'right', fontWeight: 700, color: Number(live.difference) === 0 ? 'var(--green)' : 'var(--maroon)' }}>₹{rs(Math.abs(Number(live.difference)))}</td></tr>
              <Row k="Left in drawer for tomorrow" v={Number(live.left_in_drawer)} /></>}
          </tbody></table>
          {live && <p style={{ fontSize: 12.5, color: 'var(--muted)', marginTop: 8 }}>Closed by {live.closed_by_name} at {dt(live.closed_at)}{live.note && ` · Note: ${live.note}`}</p>}
        </div>
        <div className="card num"><b>Cash out</b>
          <table className="t" style={{ marginTop: 6 }}><tbody>
            {(outs ?? []).map((o) => <tr key={o.id} style={o.cancelled_reason ? { textDecoration: 'line-through', color: 'var(--muted)' } : {}}>
              <td>{dt(o.at)}</td><td>{o.reason}{o.cancelled_reason && ` (cancelled: ${o.cancelled_reason})`}<div style={{ color: 'var(--muted)', fontSize: 12 }}>{o.by_name}</div></td>
              <td style={{ textAlign: 'right' }}>₹{rs(o.amount)}</td>
              <td>{!o.cancelled_reason && !live && staff.role !== 'cashier' && <CancelCashOut id={o.id} />}</td></tr>)}
            {!outs?.length && <tr><td style={{ color: 'var(--muted)' }}>None.</td></tr>}</tbody></table>
          {!live && day === today && <CashOut />}
        </div>
        <div>
          {!live && <CloseDay date={day} expected={Number(sum.expected_cash)} />}
          {live && staff.role !== 'cashier' && <Reopen date={day} />}
          {(closes ?? []).filter((c) => c.reopened).map((c) => <p key={c.id} style={{ fontSize: 12.5, color: 'var(--muted)', marginTop: 10 }}>Earlier close at {dt(c.closed_at)} by {c.closed_by_name} (counted ₹{rs(c.counted_cash)}) was reopened by {c.reopened_by_name}: {c.reopen_reason}</p>)}
        </div>
      </div>
      <div className="card num" style={{ marginTop: 14 }}><b>Recent closes</b>
        <table className="t" style={{ marginTop: 6 }}><thead><tr><th>Day</th><th>Counted</th><th>Difference</th><th>Closed by</th></tr></thead><tbody>
          {(history ?? []).map((h) => <tr key={h.close_date}><td><Link href={`/day-close?d=${h.close_date}`}>{nice(h.close_date)}</Link></td><td>₹{rs(h.counted_cash)}</td>
            <td style={{ color: Number(h.difference) === 0 ? 'var(--green)' : 'var(--maroon)' }}>{Number(h.difference) === 0 ? 'Matches' : `${Number(h.difference) < 0 ? 'Short' : 'Over'} ₹${rs(Math.abs(Number(h.difference)))}`}</td><td>{h.closed_by_name}</td></tr>)}
          {!history?.length && <tr><td style={{ color: 'var(--muted)' }}>No days closed yet.</td></tr>}</tbody></table></div>
    </>
  )
}
