'use client'
import { supabaseBrowser } from '@/lib/supabase-browser'

export default function ShopSwitch({ shops }: { shops: { shop_id: string; shop_name: string | null; current: boolean }[] }) {
  const cur = shops.find((s) => s.current)
  if (shops.length < 2) return <div className="shop">{cur?.shop_name ?? 'Your shop'}</div>
  return (
    <select className="shop" aria-label="Shop" value={cur?.shop_id} style={{ background: 'transparent', color: 'inherit', border: '1px solid rgba(255,255,255,.3)', borderRadius: 8, padding: '4px 8px' }}
      onChange={async (e) => { const { error } = await supabaseBrowser().rpc('eb_set_shop', { p_shop: e.target.value }); if (error) alert(error.message); else window.location.href = '/rates' }}>
      {shops.map((s) => <option key={s.shop_id} value={s.shop_id} style={{ color: '#000' }}>{s.shop_name ?? 'Shop'}</option>)}
    </select>
  )
}
