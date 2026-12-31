'use server'
import { revalidatePath } from 'next/cache'
import { requireStaff, type Role } from '@/lib/staff'
import { supabaseServer, supabaseService } from '@/lib/supabase-server'
import { toMobile } from '@/lib/phone'

export type ActionResult = { ok: boolean; text: string }

const ROLES: Role[] = ['manager', 'cashier']

// Owner adds a staff login (mobile number + password, decision 112) to their shop.
// The service key only creates or finds the login; linking it to the shop is done with the
// owner's own session, so the database decides which shop it goes to.
export async function addStaff(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  await requireStaff(['owner'])
  const name = String(form.get('name') ?? '').trim()
  const phone = toMobile(String(form.get('mobile') ?? ''))
  const password = String(form.get('password') ?? '')
  const role = String(form.get('role') ?? '') as Role
  const branch = String(form.get('branch_id') ?? '') || null
  const all = form.get('all_branches') === 'on'
  if (!name || name.length > 60) return { ok: false, text: 'Enter a name (up to 60 letters).' }
  if (!phone) return { ok: false, text: 'Enter a 10-digit mobile number.' }
  if (password.length < 8) return { ok: false, text: 'The password must be at least 8 characters.' }
  if (!ROLES.includes(role)) return { ok: false, text: 'Pick Manager or Cashier.' }

  const svc = supabaseService()
  let userId: string | undefined
  let existed = false
  const created = await svc.auth.admin.createUser({ phone, password, phone_confirm: true })
  if (created.error) {
    // Already has a login (e.g. an owner trial that was never used, or switched off elsewhere): link it.
    const { data: id } = await svc.rpc('eb_user_id_by_phone', { p_phone: phone })
    if (!id) return { ok: false, text: `Could not create the login: ${created.error.message}` }
    userId = id as string; existed = true
  } else userId = created.data.user?.id
  if (!userId) return { ok: false, text: 'Could not create the login.' }

  const { error } = await supabaseServer().rpc('eb_link_staff', { p_user: userId, p_name: name, p_role: role, p_branch: branch, p_all: all })
  if (error) return { ok: false, text: error.message }
  revalidatePath('/staff')
  return { ok: true, text: existed ? `${name} already had a login; it now works in this shop as ${role}. Their password is unchanged; use Set password if they need a new one.` : `${name} added as ${role}. They sign in with ${phone.slice(3)} and the password; give it to them in person.` }
}

// Owner sets a new password for one of their staff (staff forget passwords; no SMS is used).
// The owner's own session checks the person is staff of this shop before the service key is used.
export async function setPassword(userId: string, password: string): Promise<ActionResult> {
  await requireStaff(['owner'])
  if (password.length < 8) return { ok: false, text: 'The password must be at least 8 characters.' }
  const { data: s } = await supabaseServer().from('eb_staff').select('name,role').eq('user_id', userId).maybeSingle()
  if (!s) return { ok: false, text: 'Staff not found.' }
  if (s.role === 'owner') return { ok: false, text: 'The owner signs in with an OTP and has no password.' }
  const { error } = await supabaseService().auth.admin.updateUserById(userId, { password })
  if (error) return { ok: false, text: 'Could not set the password. Please try again.' }
  await supabaseServer().rpc('eb_log_password_set', { p_user: userId })
  return { ok: true, text: `New password set for ${s.name}. Give it to them in person.` }
}

export async function setActive(form: FormData) {
  await requireStaff(['owner'])
  await supabaseServer().rpc('eb_set_staff_active', { p_user: String(form.get('user_id')), p_active: form.get('active') === 'true' })
  revalidatePath('/staff')
}
