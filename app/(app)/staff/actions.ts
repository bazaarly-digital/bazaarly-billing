'use server'
import { revalidatePath } from 'next/cache'
import { requireStaff, type Role } from '@/lib/staff'
import { supabaseService } from '@/lib/supabase-server'

export type ActionResult = { ok: boolean; text: string }

const ROLES: Role[] = ['manager', 'cashier']

// Owner adds a staff login (email + temporary password).
export async function addStaff(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const owner = await requireStaff(['owner'])
  const name = String(form.get('name') ?? '').trim()
  const email = String(form.get('email') ?? '').trim().toLowerCase()
  const password = String(form.get('password') ?? '')
  const role = String(form.get('role') ?? '') as Role
  if (!name || name.length > 60) return { ok: false, text: 'Enter a name (up to 60 letters).' }
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { ok: false, text: 'Enter a valid email.' }
  if (password.length < 8) return { ok: false, text: 'The temporary password must be at least 8 characters.' }
  if (!ROLES.includes(role)) return { ok: false, text: 'Pick Manager or Cashier.' }

  const svc = supabaseService()
  let userId: string | undefined
  const created = await svc.auth.admin.createUser({ email, password, email_confirm: true })
  if (created.error) {
    // Already has a login (e.g. a store account): link it instead of making a second one.
    const { data: prof } = await svc.from('profiles').select('id').eq('email', email).maybeSingle()
    if (!prof) return { ok: false, text: `Could not create the login: ${created.error.message}` }
    userId = prof.id
  } else userId = created.data.user?.id
  if (!userId) return { ok: false, text: 'Could not create the login.' }

  const { data: existing } = await svc.from('eb_staff').select('role').eq('user_id', userId).maybeSingle()
  if (existing?.role === 'owner') return { ok: false, text: 'That person is the owner.' }
  const { error } = await svc.from('eb_staff').upsert({ user_id: userId, name, role, active: true })
  if (error) return { ok: false, text: error.message }
  await svc.from('eb_activity_log').insert({ user_id: owner.user_id, user_name: owner.name, action: 'staff.added', details: { name, email, role } })
  revalidatePath('/staff')
  return { ok: true, text: created.error ? `${name} already had a login; it now works in Ease Bill as ${role}.` : `${name} added as ${role}. Give them the temporary password in person.` }
}

export async function setActive(form: FormData) {
  const owner = await requireStaff(['owner'])
  const userId = String(form.get('user_id'))
  const active = form.get('active') === 'true'
  if (userId === owner.user_id) return
  const svc = supabaseService()
  const { data: s } = await svc.from('eb_staff').select('name,role').eq('user_id', userId).maybeSingle()
  if (!s || s.role === 'owner') return
  await svc.from('eb_staff').update({ active }).eq('user_id', userId)
  await svc.from('eb_activity_log').insert({ user_id: owner.user_id, user_name: owner.name, action: active ? 'staff.enabled' : 'staff.disabled', details: { name: s.name } })
  revalidatePath('/staff')
}
