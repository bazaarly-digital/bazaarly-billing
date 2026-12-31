'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { supabaseBrowser } from '@/lib/supabase-browser'
import { INDIAN_STATES } from '@/lib/money'

export default function SettingsForm({ shop, fy, nextNo }: { shop: any; fy: string; nextNo: number }) {
  const router = useRouter()
  const [f, setF] = useState<Record<string, string>>(Object.fromEntries(['shop_name', 'address', 'phone', 'gstin', 'pan', 'state_code', 'upi_id', 'terms', 'bill_prefix', 'cashier_discount_limit'].map((k) => [k, shop?.[k] == null ? '' : String(shop[k])])))
  const [next, setNext] = useState(String(nextNo))
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const set = (k: string, v: string) => setF({ ...f, [k]: v })

  async function save(e: React.FormEvent) {
    e.preventDefault(); setMsg(null)
    const st = INDIAN_STATES.find(([c]) => c === f.state_code)
    if (f.gstin && st && f.gstin.slice(0, 2) !== st[0]) { setMsg({ ok: false, text: `The GSTIN starts with ${f.gstin.slice(0, 2)} but the state code is ${st[0]}. Check both.` }); return }
    const sb = supabaseBrowser()
    const { error } = await sb.rpc('eb_save_shop', { p: { ...f, state_name: st?.[1] ?? '' } })
    if (error) {
      const m = error.message
      setMsg({ ok: false, text: m.includes('gstin_check') ? 'GSTIN must be 15 characters, starting with the 2-digit state code.' : m.includes('pan_check') ? 'PAN must look like ABCDE1234F.' : m.includes('upi_id_check') ? 'UPI ID must look like name@bank.' : m.includes('bill_prefix') ? 'Bill prefix must be 1 to 6 letters.' : m })
      return
    }
    if (Number(next) !== nextNo) {
      const r = await sb.rpc('eb_set_next_bill_no', { p_next: Number(next) })
      if (r.error) { setMsg({ ok: false, text: r.error.message }); return }
    }
    setMsg({ ok: true, text: 'Settings saved.' }); router.refresh()
  }
  const inp = (k: string, label: string, ph = '', up = false) => (
    <div><label className="f" htmlFor={`s-${k}`}>{label}</label>
      <input id={`s-${k}`} className="in" placeholder={ph} value={f[k]} onChange={(e) => set(k, up ? e.target.value.toUpperCase() : e.target.value)} /></div>)
  const prefix = (f.bill_prefix || 'GST').toUpperCase()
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
          <div><label className="f" htmlFor="s-next">Next bill number this year</label><input id="s-next" className="in num" inputMode="numeric" value={next} onChange={(e) => setNext(e.target.value.replace(/\D/g, ''))} /></div>
          <div><label className="f">Next bill will be</label><div className="in num" style={{ background: 'var(--bg)' }}>{prefix}/{fy}/{String(Number(next) || 1).padStart(5, '0')}</div></div>
        </div>
        <p style={{ fontSize: 12.5, color: 'var(--muted)', marginTop: 8 }}>Coming from other software? Set the next number to carry on its series. The number can only move forward, never back. A new series starts each April.</p>
      </div>
      <div className="card" style={{ marginTop: 14 }}>
        <b>Discounts</b>
        <div style={{ maxWidth: 280 }}>{inp('cashier_discount_limit', 'Most a cashier can give on one bill (₹)', '0')}</div>
        <p style={{ fontSize: 12.5, color: 'var(--muted)', marginTop: 8 }}>The owner and managers can give any discount. Every discount shows in the activity log.</p>
      </div>
      <button className="btn pri" style={{ marginTop: 16 }}>Save settings</button>
    </form>
  )
}
