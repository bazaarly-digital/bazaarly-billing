'use client'
import { useEffect, useState } from 'react'
import InvoiceDoc, { type DocData } from '@/components/InvoiceDoc'
import { supabaseBrowser } from '@/lib/supabase-browser'
import PrintBar from '../PrintBar'

export default function Estimate() {
  const [d, setD] = useState<DocData | null>(null)
  useEffect(() => {
    const raw = sessionStorage.getItem('eb_estimate'); if (!raw) return
    const { quote, customer, at } = JSON.parse(raw)
    supabaseBrowser().from('eb_shop').select('*').eq('id', 1).single().then(({ data: shop }) =>
      setD({ kind: 'estimate', shop, date: at, customer, lines: quote.lines, payments: [], t: { ...quote.totals, rates: quote.rates } }))
  }, [])
  return <>{d ? <><PrintBar /><InvoiceDoc d={d} /></> : <p style={{ padding: 20 }}>Nothing to print. Make the estimate from the Bill screen.</p>}</>
}
