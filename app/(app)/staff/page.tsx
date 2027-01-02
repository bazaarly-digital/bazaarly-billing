import { requireStaff, ROLE_LABEL, type Role } from '@/lib/staff'
import { supabaseServer } from '@/lib/supabase-server'
import AddStaffForm from './AddStaffForm'
import { setActive } from './actions'
import SetPassword from './SetPassword'
import { showMobile } from '@/lib/phone'
import { loadAccess } from '@/lib/access'
import Link from 'next/link'

export const dynamic = 'force-dynamic'

export default async function StaffPage() {
  const me = await requireStaff(['owner'])
  const sb = supabaseServer()
  const [{ data }, { data: branches }] = await Promise.all([sb.from('eb_staff').select('user_id,name,role,active,created_at,branch_id,all_branches,login').eq('is_support', false).order('created_at'),
    sb.from('eb_branches').select('id,name').eq('active', true).order('created_at')])
  const access = await loadAccess()
  const many = (branches ?? []).length > 1
  const bname = (id: string | null) => (branches ?? []).find((b) => b.id === id)?.name ?? ''
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 380px', gap: 24 }}>
      <section>
        <h1>Staff</h1>
        <p className="sub">Who can sign in to Ease Bill. Staff sign in with their mobile number and the password you set. Cashiers can bill but can&apos;t change rates, see the activity log or add staff.</p>
        {access?.staff_limit != null && <p style={{ fontSize: 13.5, marginBottom: 8 }}><span className="tag">{access.staff_count} of {access.staff_limit} staff on your plan</span>{access.staff_count >= access.staff_limit && <> Need more? <Link href="/plans">Upgrade</Link></>}</p>}
        <div className="card">
          <table className="t">
            <thead><tr><th>Name</th><th>Role</th>{many && <th>Branch</th>}<th>Status</th><th></th></tr></thead>
            <tbody>{(data ?? []).map((s) => (
              <tr key={s.user_id}>
                <td><b>{s.name}</b>{s.user_id === me.user_id && <span style={{ color: 'var(--muted)' }}> (you)</span>}<div className="num" style={{ fontSize: 12, color: 'var(--muted)' }}>{showMobile(s.login)}</div></td>
                <td><span className="tag">{ROLE_LABEL[s.role as Role]}</span></td>
                {many && <td>{s.role === 'owner' || s.all_branches ? 'All branches' : bname(s.branch_id)}</td>}
                <td style={{ color: s.active ? 'var(--green)' : 'var(--maroon)' }}>{s.active ? 'Can sign in' : 'Turned off'}</td>
                <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>{s.role !== 'owner' && s.active && <SetPassword userId={s.user_id} name={s.name} />} {s.role !== 'owner' && (
                  <form action={setActive}><input type="hidden" name="user_id" value={s.user_id} /><input type="hidden" name="active" value={String(!s.active)} />
                    <button className="btn" style={{ padding: '6px 12px', fontSize: 13 }}>{s.active ? 'Turn off' : 'Turn on'}</button></form>)}</td>
              </tr>))}</tbody>
          </table>
        </div>
      </section>
      <aside><AddStaffForm branches={branches ?? []} /></aside>
    </div>
  )
}
