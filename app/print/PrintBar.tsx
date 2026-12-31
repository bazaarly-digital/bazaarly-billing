'use client'
import { useEffect } from 'react'
export default function PrintBar({ auto }: { auto?: boolean }) {
  useEffect(() => { if (auto) setTimeout(() => window.print(), 400) }, [auto])
  return <div className="bar"><button onClick={() => window.print()}>Print</button><button onClick={() => window.close()}>Close</button></div>
}
