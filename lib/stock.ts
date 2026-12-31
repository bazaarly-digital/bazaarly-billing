export type Item = {
  id: string; name: string; category: string | null; hsn: string | null; gst_pct: number; pricing: 'weight' | 'mrp'
  purity_id: string | null; making_type: 'per_g' | 'fixed' | 'pct'; making_value: number; va_pct: number
  barcode_prefix: string; next_seq: number; active: boolean
}
export type Piece = {
  id: string; item_id: string; tag: string; old_tag: string | null; gross_g: number | null; stone_g: number; net_g: number | null
  stone_value: number; va_pct: number; making_type: Item['making_type']; making_value: number; huid: string | null
  mrp: number | null; notes: string | null; status: 'in_stock' | 'sold' | 'removed'; created_at: string
}
export const MAKING_LABEL: Record<Item['making_type'], string> = { per_g: '₹ per gram', fixed: '₹ per piece', pct: '% of gold value' }
export const makingText = (t: Item['making_type'], v: number) =>
  !v ? '—' : t === 'per_g' ? `₹${v}/g` : t === 'fixed' ? `₹${v}` : `${v}%`
export const g3 = (n: number | null | undefined) => (n == null ? '—' : Number(n).toFixed(3))
export const toNum = <T extends Record<string, any>>(r: T, keys: string[]) => {
  const o: any = { ...r }; for (const k of keys) if (o[k] != null) o[k] = Number(o[k]); return o as T
}
export const ITEM_NUMS = ['gst_pct', 'making_value', 'va_pct', 'next_seq']
export const PIECE_NUMS = ['gross_g', 'stone_g', 'net_g', 'stone_value', 'va_pct', 'making_value', 'mrp']
