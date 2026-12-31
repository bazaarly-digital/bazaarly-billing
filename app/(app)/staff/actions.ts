'use server'
import { revalidatePath } from 'next/cache'
import { requireStaff, type Role } from '@/lib/staff'
import { supabaseServer, supabaseService } from '@/lib/supabase-server'

export type ActionResult = { ok: boolean; text: string }

const ROLES: Role[] = ['manager', 'cashier']

// Owner adds a staff login (email + temporary password) to the shop they are working in.
// The service key only creates or finds the login; linking it to the shop is done with the
// owner's own session, so the database decides which shop it goes to.
export async function addStaff(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  await requireStaff(['owner'])
  const name = String(form.get('name') ?? '').trim()
  const email = String(form.get('email') ?? '').trim().toLowerCase()
  const password = String(form.get('password') ?? '')
  const role = String(form.get('role') ?? '') as Role
  const branch = String(form.get('branch_id') ?? '') || null
  const all = form.get('all_branches') === 'on'
  if (!name || name.length > 60) return { ok: false, text: 'Enter a name (up to 60 letters).' }
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { ok: false, text: 'Enter a valid email.' }
  if (password.length < 8) return { ok: false, text: 'The temporary password must be at least 8 characters.' }
  if (!ROLES.includes(role)) return { ok: false, text: 'Pick Manager or Cashier.' }

  const svc = supabaseService()
  let userId: string | undefined
  let existed = false
  const created = await svc.auth.admin.createUser({ email, password, email_confirm: true })
  if (created.error) {
    // Already has a login (e.g. works in another shop): link it instead of making a second one.
    const { data: id } = await svc.rpc('eb_user_id_by_email', { p_email: email })
    if (!id) return { ok: false, text: `Could not create the login: ${created.error.message}` }
    userId = id as string; existed = true
  } else userId = created.data.user?.id
  if (!userId) return { ok: false, text: 'Could not create the login.' }

  const { error } = await supabaseServer().rpc('eb_link_staff', { p_user: userId, p_name: name, p_role: role, p_branch: branch, p_all: all })
  if (error) return { ok: false, text: error.message }
  revalidatePath('/staff')
  return { ok: true, text: existed ? `${name} already had a login; it now works in this shop as ${role}. Their password is unchanged.` : `${name} added as ${role}. Give them the temporary password in person.` }
}

export async function setActive(form: FormData) {
  await requireStaff(['owner'])
  await supabaseServer().rpc('eb_set_staff_active', { p_user: String(form.get('user_id')), p_active: form.get('active') === 'true' })
  revalidatePath('/staff')
}
