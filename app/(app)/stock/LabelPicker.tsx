'use client'
import { useRef, useState } from 'react'

// Wraps the stock table: tick pieces, then open their tags for printing.
export default function LabelPicker({ pieceIds, children }: { pieceIds: string[]; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const [n, setN] = useState(0)
  const picked = () => Array.from(ref.current?.querySelectorAll<HTMLInputElement>('input[name=label]:checked') ?? []).map((c) => c.value)
  const all = (on: boolean) => { ref.current?.querySelectorAll<HTMLInputElement>('input[name=label]').forEach((c) => (c.checked = on)); setN(on ? pieceIds.length : 0) }
  return (
    <div className="card">
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 8 }}>
        <button type="button" className="btn" style={{ padding: '6px 12px', fontSize: 13 }} onClick={() => all(n < pieceIds.length)}>{n < pieceIds.length ? 'Tick all' : 'Untick all'}</button>
        <span style={{ color: 'var(--muted)', fontSize: 13 }}>{n} ticked</span>
        <button type="button" className="btn pri" style={{ marginLeft: 'auto', padding: '6px 14px', fontSize: 13 }} disabled={!n}
          onClick={() => window.open('/labels?ids=' + picked().join(','), '_blank')}>Print tags</button>
      </div>
      <div ref={ref} onChange={() => setN(picked().length)}>{children}</div>
    </div>
  )
}
