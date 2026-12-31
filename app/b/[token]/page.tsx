import type { Metadata } from 'next'
import { supabaseServer } from '@/lib/supabase-server'
import InvoiceDoc, { type DocData } from '@/components/InvoiceDoc'
import PrintBar from '@/app/print/PrintBar'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Your bill', robots: { index: false, follow: false } }

// Customer's bill link. Shows only this one bill; everything comes from eb_public_bill.
export default async function PublicBill({ params }: { params: { token: string } }) {
  const { data } = /^[0-9a-f]{64}$/.test(params.token) ? await supabaseServer().rpc('eb_public_bill', { p_token: params.token }) : { data: null }
  if (!data) return <div style={{ fontFamily: 'Inter, Arial', padding: 40, textAlign: 'center', color: '#5f6b6b' }}>This bill link is not available. Please ask the shop.</div>
  const b = data.bill
  const d: DocData = { kind: 'invoice', shop: data.shop, no: b.bill_no, date: b.created_at, deleted: b.status === 'deleted' ? 'deleted' : null,
    customer: { name: b.customer_name, phone: null, gstin: b.customer_gstin, state_code: b.customer_state_code, maskedPhone: b.customer_phone } as any,
    lines: data.lines, payments: data.payments, t: { ...b, value: data.lines.reduce((a: number, l: any) => a + Number(l.line_value), 0) } }
  return <><PrintBar /><InvoiceDoc d={d} /></>
}
