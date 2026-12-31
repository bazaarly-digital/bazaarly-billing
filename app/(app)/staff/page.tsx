import { requireStaff, ROLE_LABEL, type Role } from '@/lib/staff'
import { supabaseServer } from '@/lib/supabase-server'
import AddStaffForm from './AddStaffForm'
import { setActive } from './actions'

export const dynamic = 'force-dynamic'

export default async function StaffPage() {
  const me = await requireStaff(['owner'])
  const { data } = await supabaseServer().from('eb_staff').select('user_id,name,role,active,created_at').order('created_at')
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 380px', gap: 24 }}>
      <section>
        <h1>Staff</h1>
        <p className="sub">Who can sign in to Ease Bill. Cashiers can bill but can&apos;t change rates, see the activity log or add staff.</p>
        <div className="card">
          <table className="t">
            <thead><tr><th>Name</th><th>Role</th><th>Status</th><th></th></tr></thead>
            <tbody>{(data ?? []).map((s) => (
              <tr key={s.user_id}>
                <td><b>{s.name}</b>{s.user_id === me.user_id && <span style={{ color: 'var(--muted)' }}> (you)</span>}</td>
                <td><span className="tag">{ROLE_LABEL[s.role as Role]}</span></td>
                <td style={{ color: s.active ? 'var(--green)' : 'var(--maroon)' }}>{s.active ? 'Can sign in' : 'Turned off'}</td>
                <td style={{ textAlign: 'right' }}>{s.role !== 'owner' && (
                  <form action={setActive}><input type="hidden" name="user_id" value={s.user_id} /><input type="hidden" name="active" value={String(!s.active)} />
                    <button className="btn" style={{ padding: '6px 12px', fontSize: 13 }}>{s.active ? 'Turn off' : 'Turn on'}</button></form>)}</td>
              </tr>))}</tbody>
          </table>
        </div>
      </section>
      <aside><AddStaffForm /></aside>
    </div>
  )
}
