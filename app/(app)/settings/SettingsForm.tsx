'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { supabaseBrowser } from '@/lib/supabase-browser'
import { INDIAN_STATES } from '@/lib/money'

export default function SettingsForm({ shop, fy, nextNo, branch, multiBranch }: { shop: any; fy: string; nextNo: number | null; branch: any; multiBranch: boolean }) {
  const router = useRouter()
  const [f, setF] = useState<Record<string, string>>(Object.fromEntries(['shop_name', 'address', 'phone', 'gstin', 'pan', 'state_code', 'upi_id', 'terms', 'bill_prefix', 'cashier_discount_limit', 'og_deduction_pct', 'points_per_100', 'point_value', 'points_min_redeem'].map((k) => [k, shop?.[k] == null ? '' : String(shop[k])])))
  const [next, setNext] = useState(String(nextNo ?? 1))
  const [linkOn, setLinkOn] = useState<boolean>(shop?.bill_link_on ?? true)
  const [tiers, setTiers] = useState<{ name: string; min_spend: string }[]>((shop?.tiers ?? []).map((t: any) => ({ name: t.name, min_spend: String(t.min_spend) })))
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const set = (k: string, v: string) => setF({ ...f, [k]: v })

  async function save(e: React.FormEvent) {
    e.preventDefault(); setMsg(null)
    const st = INDIAN_STATES.find(([c]) => c === f.state_code)
    if (f.gstin && st && f.gstin.slice(0, 2) !== st[0]) { setMsg({ ok: false, text: `The GSTIN starts with ${f.gstin.slice(0, 2)} but the state code is ${st[0]}. Check both.` }); return }
    const sb = supabaseBrowser()
    const { error } = await sb.rpc('eb_save_shop', { p: { ...f, state_name: st?.[1] ?? '', bill_link_on: linkOn, tiers: tiers.filter((t) => t.name.trim()).map((t) => ({ name: t.name.trim(), min_spend: Number(t.min_spend || 0) })) } })
    if (error) {
      const m = error.message
      setMsg({ ok: false, text: m.includes('gstin_check') ? 'GSTIN must be 15 characters, starting with the 2-digit state code.' : m.includes('pan_check') ? 'PAN must look like ABCDE1234F.' : m.includes('upi_id_check') ? 'UPI ID must look like name@bank.' : m.includes('bill_prefix') ? 'Bill prefix must be 1 to 6 letters.' : m })
      return
    }
    if (nextNo !== null && Number(next) !== nextNo) {
      const r = await sb.rpc('eb_set_next_bill_no', { p_next: Number(next) })
      if (r.error) { setMsg({ ok: false, text: r.error.message }); return }
    }
    setMsg({ ok: true, text: 'Settings saved.' }); router.refresh()
  }
  const inp = (k: string, label: string, ph = '', up = false) => (
    <div><label className="f" htmlFor={`s-${k}`}>{label}</label>
      <input id={`s-${k}`} className="in" placeholder={ph} value={f[k]} onChange={(e) => set(k, up ? e.target.value.toUpperCase() : e.target.value)} /></div>)
  const prefix = (branch?.bill_prefix || f.bill_prefix || 'GST').toUpperCase()
  return (
    <form onSubmit={save} style={{ maxWidth: 860 }}>
      <h1>Settings</h1>
      <p className="sub">These details print on every bill. Only the owner can change them, and every change is saved in the activity log.</p>
      {msg && <div className={`banner ${msg.ok ? 'ok' : 'err'}`} role="status">{msg.text}</div>}
      <div className="card">
        <b>Shop details</b>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          {inp('shop_name', 'Shop name (as on GST registration)')}{inp('phone', 'Phone')}
        </div>
        {inp('address', 'Address')}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
          {inp('gstin', 'GSTIN', '15 characters', true)}{inp('pan', 'PAN', 'ABCDE1234F', true)}
          <div><label className="f" htmlFor="s-st">State</label><select id="s-st" className="in" value={f.state_code} onChange={(e) => set('state_code', e.target.value)}>
            <option value="">Pick…</option>{INDIAN_STATES.map(([c, n]) => <option key={c} value={c}>{c} · {n}</option>)}</select></div>
        </div>
        {inp('upi_id', 'UPI ID for the payment QR', 'shopname@bank')}
        <label className="f" htmlFor="s-terms">Terms printed on the invoice (one per line)</label>
        <textarea id="s-terms" className="in" rows={5} value={f.terms} onChange={(e) => set('terms', e.target.value)} />
      </div>
      <div className="card" style={{ marginTop: 14 }}>
        <b>Bill numbers</b>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
          {inp('bill_prefix', 'Prefix', 'GST', true)}
          {nextNo === null ? <p style={{ fontSize: 13, color: 'var(--muted)', gridColumn: 'span 2' }}>Each branch has its own bill numbers. Pick a branch in the top bar to change its next bill number.</p> : <>
          <div><label className="f" htmlFor="s-next">Next bill number this year{multiBranch && branch ? ` (${branch.name})` : ''}</label><input id="s-next" className="in num" inputMode="numeric" value={next} onChange={(e) => setNext(e.target.value.replace(/\D/g, ''))} /></div>
          <div><label className="f">Next bill will be</label><div className="in num" style={{ background: 'var(--bg)' }}>{prefix}/{fy}/{String(Number(next) || 1).padStart(5, '0')}</div></div></>}
        </div>
        <p style={{ fontSize: 12.5, color: 'var(--muted)', marginTop: 8 }}>Coming from other software? Set the next number to carry on its series. The number can only move forward, never back. A new series starts each April.</p>
      </div>
      <div className="card" style={{ marginTop: 14 }}>
        <b>Discounts</b>
        <div style={{ maxWidth: 280 }}>{inp('cashier_discount_limit', 'Most a cashier can give on one bill (₹)', '0')}</div>
        <p style={{ fontSize: 12.5, color: 'var(--muted)', marginTop: 8 }}>The owner and managers can give any discount. Every discount shows in the activity log.</p>
      </div>
      <div className="card" style={{ marginTop: 14 }}>
        <b>Customer bill link</b>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 8 }}><input type="checkbox" checked={linkOn} onChange={(e) => setLinkOn(e.target.checked)} /> Print a QR on receipts and invoices so customers can see their bill on their phone</label>
        <p style={{ fontSize: 12.5, color: 'var(--muted)', marginTop: 6 }}>Each bill has its own secret link that shows only that bill. Turning this off stops every link at once.</p>
      </div>
      <div className="card" style={{ marginTop: 14 }}>
        <b>Old gold</b>
        <div style={{ maxWidth: 280 }}>{inp('og_deduction_pct', 'Usual deduction % (can be changed on each voucher)', '0')}</div>
      </div>
      <div className="card" style={{ marginTop: 14 }}>
        <b>Loyalty points</b>
        <p style={{ fontSize: 12.5, color: 'var(--muted)', marginTop: 4 }}>Points are off while &quot;points per ₹100&quot; is 0. Customers earn on the bill total (less any points used) and can use points as payment on a later bill.</p>
        <div className="grid3">{inp('points_per_100', 'Points earned per ₹100', '0')}{inp('point_value', 'Value of 1 point (₹)', '1')}{inp('points_min_redeem', 'Fewest points that can be used', '0')}</div>
        {Number(f.points_per_100) > 0 && Number(f.point_value) > 0 && <p className="num" style={{ marginTop: 10, background: 'var(--goldbg)', borderRadius: 10, padding: '8px 12px', fontSize: 13 }}>A ₹1,00,000 bill earns {Math.floor(1000 * Number(f.points_per_100))} points, worth ₹{(Math.floor(1000 * Number(f.points_per_100)) * Number(f.point_value)).toLocaleString('en-IN')} on a later bill ({(Number(f.points_per_100) * Number(f.point_value)).toFixed(2)}% back).</p>}
        <label className="f">Tiers (by spend in the last 12 months)</label>
        {tiers.map((t, i) => <div key={i} style={{ display: 'flex', gap: 8, marginBottom: 6 }}>
          <input className="in" aria-label={`Tier ${i + 1} name`} placeholder="Gold" value={t.name} onChange={(e) => setTiers(tiers.map((x, j) => j === i ? { ...x, name: e.target.value } : x))} />
          <input className="in num" aria-label={`Tier ${i + 1} spend`} placeholder="From ₹" inputMode="numeric" value={t.min_spend} onChange={(e) => setTiers(tiers.map((x, j) => j === i ? { ...x, min_spend: e.target.value.replace(/\D/g, '') } : x))} />
          <button type="button" className="btn" onClick={() => setTiers(tiers.filter((_, j) => j !== i))}>×</button></div>)}
        <button type="button" className="btn" style={{ padding: '6px 12px', fontSize: 13 }} onClick={() => setTiers([...tiers, { name: '', min_spend: '' }])}>+ Add tier</button>
      </div>
      <button className="btn pri" style={{ marginTop: 16 }}>Save settings</button>
    </form>
  )
}
