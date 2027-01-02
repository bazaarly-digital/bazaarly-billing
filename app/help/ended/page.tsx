import Link from 'next/link'

// Shown to Bazaarly support when the help link is old or the owner's permission has ended
export default function HelpEnded({ searchParams }: { searchParams: { m?: string } }) {
  return <main className="page" style={{ maxWidth: 520, margin: '60px auto' }}>
    <h1>Bazaarly help</h1>
    <div className="banner warn">{searchParams.m ? String(searchParams.m).slice(0, 200) : 'The owner\'s permission for Bazaarly to help has ended, or they stopped it.'}</div>
    <p className="sub">To help again, the owner taps <b>Let Bazaarly help</b> in Settings.</p>
    <Link href="/login" className="btn">Go to sign in</Link>
  </main>
}
