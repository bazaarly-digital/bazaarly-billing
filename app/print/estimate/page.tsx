'use client'
import { useEffect, useState } from 'react'
import InvoiceDoc, { type DocData } from '@/components/InvoiceDoc'
import { supabaseBrowser } from '@/lib/supabase-browser'
import { withBranch } from '@/lib/shop'
import PrintBar from '../PrintBar'

export default function Estimate() {
  const [d, setD] = useState<DocData | null>(null)
  useEffect(() => {
    const raw = sessionStorage.getItem('eb_estimate'); if (!raw) return
    const { quote, customer, at } = JSON.parse(raw)
    const sb = supabaseBrowser()
    Promise.all([sb.from('eb_shop').select('*').single(), sb.rpc('eb_branch_id')]).then(async ([{ data: shopRow }, { data: bid }]) => {
      const { data: branch } = bid ? await sb.from('eb_branches').select('*').eq('id', bid).maybeSingle() : { data: null }
      const shop = withBranch(shopRow, branch)
      setD({ kind: 'estimate', shop, date: at, customer, lines: quote.lines, payments: [], t: { ...quote.totals, rates: quote.rates } })
    })
  }, [])
  return <>{d ? <><PrintBar /><InvoiceDoc d={d} /></> : <p style={{ padding: 20 }}>Nothing to print. Make the estimate from the Bill screen.</p>}</>
}
