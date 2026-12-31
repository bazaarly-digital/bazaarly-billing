'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { supabaseBrowser } from '@/lib/supabase-browser'
import { purityName } from '@/lib/format'
import { MAKING_LABEL, makingText, type Item } from '@/lib/stock'
import type { Purity } from '@/lib/rates'

const EMPTY = { id: '', name: '', category: '', hsn: '7113', gst_pct: '3', pricing: 'weight', purity_id: '', making_type: 'per_g', making_value: '0', va_pct: '0', barcode_prefix: '', active: true }
type Form = typeof EMPTY

export default function ItemsEditor({ items, purities, inStock, canEdit }: { items: Item[]; purities: Purity[]; inStock: Record<string, number>; canEdit: boolean }) {
  const router = useRouter()
  const [f, setF] = useState<Form>({ ...EMPTY, purity_id: purities.find((p) => p.code === '22K')?.id ?? '' })
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const set = (k: keyof Form, v: string | boolean) => setF({ ...f, [k]: v })
  const editing = !!f.id

  function edit(i: Item) {
    setMsg(null)
    setF({ id: i.id, name: i.name, category: i.category ?? '', hsn: i.hsn ?? '', gst_pct: String(i.gst_pct), pricing: i.pricing, purity_id: i.purity_id ?? '',
      making_type: i.making_type, making_value: String(i.making_value), va_pct: String(i.va_pct), barcode_prefix: i.barcode_prefix, active: i.active })
  }
  async function save(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setMsg(null)
    const { error } = await supabaseBrowser().rpc('eb_save_item', { p: f })
    setBusy(false)
    if (error) {
      const t = error.message.includes('eb_items_barcode_prefix_key') ? 'That barcode prefix is already used by another item.'
        : error.message.includes('eb_items_name_key') ? 'An item with that name already exists.'
        : error.message.includes('barcode_prefix_check') ? 'Barcode prefix must be 2 to 8 letters (A–Z).'
        : error.message.includes('hsn_check') ? 'HSN must be 4 to 8 digits.' : error.message
      setMsg({ ok: false, text: t }); return
    }
    setMsg({ ok: true, text: editing ? `Saved ${f.name}.` : `${f.name} added. Now add its pieces.` })
    if (!editing) setF({ ...EMPTY, purity_id: f.purity_id })
    router.refresh()
  }

  return (
    <div style={{ display: 'grid', gridTemplateColumns: canEdit ? 'minmax(0,1fr) 420px' : '1fr', gap: 24 }}>
      <section>
        <p style={{ marginBottom: 6 }}><Link href="/stock">← Stock</Link></p>
        <h1>Item names</h1>
        <p className="sub">An item name is made once, such as &quot;Gold Chain&quot;. It holds the category, GST, purity, the usual VA and making charge, and the barcode prefix. Then each piece is added under it with its own tag and weight.</p>
        <div className="card">
          <table className="t num">
            <thead><tr><th>Item name</th><th>Category</th><th>Pricing</th><th>VA</th><th>Making</th><th>GST</th><th>Prefix</th><th>In stock</th><th></th></tr></thead>
            <tbody>{items.map((i) => {
              const pu = purities.find((p) => p.id === i.purity_id)
              return (
                <tr key={i.id} style={i.active ? {} : { opacity: 0.5 }}>
                  <td><b>{i.name}</b>{!i.active && ' (hidden)'}</td><td>{i.category ?? '—'}</td>
                  <td>{i.pricing === 'mrp' ? 'Fixed price (MRP)' : `By weight · ${pu ? purityName(pu) : '?'}`}</td>
                  <td>{i.pricing === 'mrp' ? '—' : `${i.va_pct}%`}</td><td>{i.pricing === 'mrp' ? '—' : makingText(i.making_type, i.making_value)}</td>
                  <td>{i.gst_pct}%</td><td><span className="tag">{i.barcode_prefix}</span></td><td>{inStock[i.id] ?? 0}</td>
                  <td>{canEdit && <button className="btn" style={{ padding: '5px 10px', fontSize: 12.5 }} onClick={() => edit(i)}>Edit</button>}</td>
                </tr>)
            })}
            {items.length === 0 && <tr><td colSpan={9} style={{ color: 'var(--muted)' }}>No item names yet. Add the first one on the right.</td></tr>}</tbody>
          </table>
        </div>
      </section>
      {canEdit && (
        <form onSubmit={save} className="card" style={{ alignSelf: 'start' }}>
          <b style={{ fontSize: 15 }}>{editing ? `Edit ${f.name}` : 'New item name'}</b>
          {msg && <div className={`banner ${msg.ok ? 'ok' : 'err'}`} style={{ marginTop: 10, marginBottom: 0 }} role="status">{msg.text}</div>}
          <label className="f" htmlFor="i-name">Item name</label>
          <input id="i-name" className="in" required maxLength={60} value={f.name} onChange={(e) => set('name', e.target.value)} placeholder="Gold Chain" />
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div><label className="f" htmlFor="i-cat">Category</label><input id="i-cat" className="in" value={f.category} onChange={(e) => set('category', e.target.value)} placeholder="Gold ornaments" /></div>
            <div><label className="f" htmlFor="i-pre">Barcode prefix</label>
              <input id="i-pre" className="in" required disabled={editing} maxLength={8} value={f.barcode_prefix} onChange={(e) => set('barcode_prefix', e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))} placeholder="GCH" />
              <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 4 }}>{editing ? 'Fixed once tags exist.' : `Tags: ${f.barcode_prefix || 'GCH'}0001, ${f.barcode_prefix || 'GCH'}0002 …`}</div></div>
            <div><label className="f" htmlFor="i-hsn">HSN</label><input id="i-hsn" className="in" inputMode="numeric" value={f.hsn} onChange={(e) => set('hsn', e.target.value.replace(/\D/g, ''))} /></div>
            <div><label className="f" htmlFor="i-gst">GST %</label><select id="i-gst" className="in" value={f.gst_pct} onChange={(e) => set('gst_pct', e.target.value)}>{['3', '5', '12', '18', '0'].map((g) => <option key={g} value={g}>{g}%</option>)}</select></div>
          </div>
          <label className="f" htmlFor="i-pr">How is it priced?</label>
          <select id="i-pr" className="in" value={f.pricing} onChange={(e) => set('pricing', e.target.value)}>
            <option value="weight">By weight: today&apos;s rate × grams + VA + making</option><option value="mrp">Fixed price (MRP, GST included)</option>
          </select>
          {f.pricing === 'weight' && <>
            <label className="f" htmlFor="i-pu">Purity</label>
            <select id="i-pu" className="in" required value={f.purity_id} onChange={(e) => set('purity_id', e.target.value)}>
              <option value="">Pick…</option>{purities.map((p) => <option key={p.id} value={p.id}>{purityName(p)}</option>)}
            </select>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
              <div><label className="f" htmlFor="i-va">VA %</label><input id="i-va" className="in" inputMode="decimal" value={f.va_pct} onChange={(e) => set('va_pct', e.target.value)} /></div>
              <div><label className="f" htmlFor="i-mt">Making</label><select id="i-mt" className="in" value={f.making_type} onChange={(e) => set('making_type', e.target.value)}>{Object.entries(MAKING_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
              <div><label className="f" htmlFor="i-mv">Making value</label><input id="i-mv" className="in" inputMode="decimal" value={f.making_value} onChange={(e) => set('making_value', e.target.value)} /></div>
            </div>
            <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 6 }}>These are the usual values. Each piece can have its own.</div>
          </>}
          {editing && <label style={{ display: 'flex', gap: 8, marginTop: 12, fontSize: 13 }}><input type="checkbox" checked={f.active} onChange={(e) => set('active', e.target.checked)} /> Show this item when adding pieces</label>}
          <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
            {editing && <button type="button" className="btn" onClick={() => { setF({ ...EMPTY }); setMsg(null) }}>Cancel</button>}
            <button className="btn pri" disabled={busy}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Save item name'}</button>
          </div>
        </form>)}
    </div>
  )
}
