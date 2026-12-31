'use client'
import { supabaseBrowser } from '@/lib/supabase-browser'
export default function SignOut() {
  return <button onClick={async () => { await supabaseBrowser().auth.signOut(); window.location.href = '/login' }}>Sign out</button>
}
