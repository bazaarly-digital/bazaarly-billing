'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { supabaseBrowser } from './supabase-browser'

// Call a database function, show its message, and refresh the page on success.
export function useRpc() {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [ok, setOk] = useState('')
  async function run<T = any>(fn: string, args: Record<string, unknown>, okText = '', refresh = true): Promise<T | null> {
    setBusy(true); setErr(''); setOk('')
    const { data, error } = await supabaseBrowser().rpc(fn, args)
    setBusy(false)
    if (error) { setErr(error.message); return null }
    if (okText) setOk(okText)
    if (refresh) router.refresh()
    return (data ?? true) as T
  }
  return { run, busy, err, ok, setErr }
}
