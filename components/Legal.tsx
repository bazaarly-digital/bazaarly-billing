import Link from 'next/link'
import { BUSINESS, FILL, TERMS_DATE } from '@/lib/legal'

// A blank the CEO still has to give us: shown clearly so it is never missed
export function F({ v, what }: { v: string; what: string }) {
  return v === FILL ? <mark style={{ background: '#fff3c4', padding: '0 4px', borderRadius: 4 }}>[to be filled: {what}]</mark> : <>{v}</>
}

export function LegalPage({ title, children }: { title: string; children: React.ReactNode }) {
  return <div className="legal">
    <header className="top" style={{ position: 'static' }}>
      <Link href="/login" className="logo"><i>e</i>Ease Bill</Link>
      <nav style={{ display: 'flex', gap: 16, marginLeft: 'auto', fontSize: 14 }}>
        <Link href="/terms">Terms</Link><Link href="/privacy">Privacy</Link><Link href="/refunds">Refunds</Link><Link href="/contact">Contact</Link>
      </nav>
    </header>
    <main className="page" style={{ maxWidth: 820, margin: '0 auto', lineHeight: 1.65 }}>
      <h1>{title}</h1>
      <p className="sub">Version of {TERMS_DATE}. Ease Bill is run by {BUSINESS.tradeName}, {BUSINESS.city}.</p>
      {children}
    </main>
  </div>
}

export function LegalLinks({ style }: { style?: React.CSSProperties }) {
  return <p style={{ fontSize: 12.5, color: 'var(--muted)', textAlign: 'center', marginTop: 14, ...style }}>
    <Link href="/terms">Terms</Link> · <Link href="/privacy">Privacy</Link> · <Link href="/refunds">Refunds</Link> · <Link href="/contact">Contact</Link>
  </p>
}
