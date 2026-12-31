'use client'
import { useState } from 'react'
import { useRpc } from '@/lib/useRpc'

export default function BillLink({ id, link, qr, off, canChange }: { id: string; link: string | null; qr: string; off: boolean; canChange: boolean }) {
  const { run, busy, err } = useRpc()
  const [copied, setCopied] = useState(false)
  return (
    <div className="card" style={{ marginTop: 14, display: 'flex', gap: 16, alignItems: 'center' }}>
      {link && <div dangerouslySetInnerHTML={{ __html: qr }} />}
      <div style={{ flex: 1 }}>
        <b>Customer&apos;s bill link</b>
        {err && <div className="banner err" style={{ marginTop: 8 }}>{err}</div>}
        {link ? <>
          <p className="sub" style={{ margin: '4px 0 8px' }}>The customer can scan the QR on the receipt or open this link to see only this bill. Their mobile is partly hidden; PAN and address are not shown.</p>
          <div style={{ display: 'flex', gap: 8 }}>
            <input className="in" readOnly value={link} aria-label="Bill link" style={{ fontSize: 12.5 }} onFocus={(e) => e.target.select()} />
            <button className="btn" onClick={async () => { await navigator.clipboard?.writeText(link).catch(() => {}); setCopied(true) }}>{copied ? 'Copied' : 'Copy'}</button>
            {canChange && <button className="btn" disabled={busy} onClick={() => run('eb_set_bill_link', { p_bill: id, p_off: true })}>Turn off</button>}
          </div></>
          : <p className="sub" style={{ margin: '4px 0 0' }}>The link for this bill is turned off. {canChange && <button className="btn" style={{ padding: '4px 10px', fontSize: 12 }} disabled={busy} onClick={() => run('eb_set_bill_link', { p_bill: id, p_off: false })}>Turn on</button>}</p>}
      </div>
    </div>
  )
}
