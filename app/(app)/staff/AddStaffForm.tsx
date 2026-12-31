'use client'
import { useFormState, useFormStatus } from 'react-dom'
import { useEffect, useRef } from 'react'
import { addStaff } from './actions'

function Submit() { const { pending } = useFormStatus(); return <button className="btn pri" style={{ marginTop: 16 }} disabled={pending}>{pending ? 'Adding…' : 'Add staff'}</button> }

export default function AddStaffForm() {
  const [state, action] = useFormState(addStaff, null)
  const ref = useRef<HTMLFormElement>(null)
  useEffect(() => { if (state?.ok) ref.current?.reset() }, [state])
  return (
    <form action={action} ref={ref} className="card">
      <b style={{ fontSize: 15 }}>Add a staff login</b>
      {state && <div className={`banner ${state.ok ? 'ok' : 'err'}`} style={{ marginTop: 10, marginBottom: 0 }} role="status">{state.text}</div>}
      <label className="f" htmlFor="sn">Name</label><input id="sn" name="name" className="in" required maxLength={60} />
      <label className="f" htmlFor="se">Email</label><input id="se" name="email" type="email" className="in" required />
      <label className="f" htmlFor="sp">Temporary password (8+ characters)</label><input id="sp" name="password" type="text" className="in" required minLength={8} autoComplete="off" />
      <label className="f" htmlFor="sr">Role</label>
      <select id="sr" name="role" className="in" defaultValue="cashier"><option value="cashier">Cashier: billing only</option><option value="manager">Manager: billing, rates, reports</option></select>
      <Submit />
    </form>
  )
}
