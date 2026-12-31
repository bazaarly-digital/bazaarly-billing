'use client'
import { useState } from 'react'
import { setPassword } from './actions'

export default function SetPassword({ userId, name }: { userId: string; name: string }) {
  const [busy, setBusy] = useState(false)
  return <button type="button" className="btn" style={{ padding: '6px 12px', fontSize: 13 }} disabled={busy}
    onClick={async () => {
      const pw = window.prompt(`New password for ${name} (8 or more characters):`)
      if (!pw) return
      setBusy(true); const r = await setPassword(userId, pw); setBusy(false); window.alert(r.text)
    }}>Set password</button>
}
