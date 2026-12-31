import Link from 'next/link'
import { requireStaff } from '@/lib/staff'
import { supabaseServer } from '@/lib/supabase-server'
import { toNum, ITEM_NUMS, type Item } from '@/lib/stock'
import type { Purity } from '@/lib/rates'
import PieceForm from '../PieceForm'
import { loadBranches } from '@/lib/branch'
import NeedBranch from '@/components/NeedBranch'

export const dynamic = 'force-dynamic'

export default async function NewPiece() {
  await requireStaff(['owner', 'manager'])
  if (!(await loadBranches()).current) return <NeedBranch what="add stock" />
  const sb = supabaseServer()
  const [{ data: items }, { data: purities }] = await Promise.all([
    sb.from('eb_items').select('*').order('name'), sb.from('eb_purities').select('*').order('sort')])
  return (
    <>
      <p style={{ marginBottom: 6 }}><Link href="/stock">← Stock</Link></p>
      <h1>New piece</h1>
      <p className="sub">Pick the item name, then enter this piece&apos;s weights. VA and making start from the item&apos;s usual values. The tag number is given automatically.</p>
      <PieceForm items={(items ?? []).map((i) => toNum(i, ITEM_NUMS)) as Item[]} purities={(purities ?? []) as Purity[]} />
    </>
  )
}
