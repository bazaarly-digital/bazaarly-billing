'use client'
import { useFormState, useFormStatus } from 'react-dom'
import { useEffect, useRef, useState } from 'react'
import { addStaff } from './actions'

function Submit() { const { pending } = useFormStatus(); return <button className="btn pri" style={{ marginTop: 16 }} disabled={pending}>{pending ? 'Adding…' : 'Add staff'}</button> }

export default function AddStaffForm({ branches }: { branches: { id: string; name: string }[] }) {
  const [role, setRole] = useState('cashier')
  const [state, action] = useFormState(addStaff, null)
  const ref = useRef<HTMLFormElement>(null)
  useEffect(() => { if (state?.ok) ref.current?.reset() }, [state])
  return (
    <form action={action} ref={ref} className="card">
      <b style={{ fontSize: 15 }}>Add a staff login</b>
      {state && <div className={`banner ${state.ok ? 'ok' : 'err'}`} style={{ marginTop: 10, marginBottom: 0 }} role="status">{state.text}</div>}
      <label className="f" htmlFor="sn">Name</label><input id="sn" name="name" className="in" required maxLength={60} />
      <label className="f" htmlFor="se">Mobile number (they sign in with this)</label><input id="se" name="mobile" inputMode="numeric" className="in num" placeholder="98765 43210" required />
      <label className="f" htmlFor="sp">Password (8+ characters)</label><input id="sp" name="password" type="text" className="in" required minLength={8} autoComplete="off" />
      <label className="f" htmlFor="sr">Role</label>
      <select id="sr" name="role" className="in" value={role} onChange={(e) => setRole(e.target.value)}><option value="cashier">Cashier: billing only</option><option value="manager">Manager: billing, rates, reports</option></select>
      {branches.length > 1 && <><label className="f" htmlFor="sb">Works in</label>
        <select id="sb" name="branch_id" className="in" defaultValue={branches[0]?.id}>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
        {role === 'manager' && <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 8, fontSize: 13.5 }}><input type="checkbox" name="all_branches" /> Can see and switch to every branch</label>}</>}
      <Submit />
    </form>
  )
}
