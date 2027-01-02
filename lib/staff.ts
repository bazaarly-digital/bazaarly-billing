import { redirect } from 'next/navigation'
import { supabaseServer } from './supabase-server'
import { isSupportEmail } from './cc'

export type Role = 'owner' | 'manager' | 'cashier'
export type Staff = { user_id: string; name: string; role: Role }

// Signed-in staff of the shop this login is working in, or redirect to login / create a shop.
export async function requireStaff(allowed?: Role[]): Promise<Staff> {
  const sb = supabaseServer()
  const { data: { user } } = await sb.auth.getUser()
  if (!user) redirect('/login')
  const { data } = await sb.from('eb_staff').select('user_id,name,role,active').eq('user_id', user.id).maybeSingle()
  if (!data || !data.active) redirect(isSupportEmail(user.email) ? '/help/ended' : '/new-shop')  // rows are limited to the current shop by the database
  if (allowed && !allowed.includes(data.role as Role)) redirect('/rates?e=no-access')
  return data as Staff
}

export const ROLE_LABEL: Record<Role, string> = { owner: 'Owner', manager: 'Manager', cashier: 'Cashier' }
