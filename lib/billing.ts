import { supabaseServer, supabaseService } from './supabase-server'
import { rzp } from './razorpay'

// The signed-in owner and their shop, or null (only the owner pays)
export async function ownerShop() {
  const sb = supabaseServer()
  const { data: { user } } = await sb.auth.getUser()
  if (!user) return null
  const [{ data: role }, { data: shopId }, { data: me }] = await Promise.all([sb.rpc('eb_role'), sb.rpc('eb_shop_id'), sb.from('eb_staff').select('name').eq('user_id', user.id).maybeSingle()])
  if (role !== 'owner' || !shopId) return null
  return { sb, user, shopId: shopId as string, name: (me?.name as string) ?? 'Owner' }
}

// Record a confirmed payment, then turn off an old auto-pay that was for a different plan
export async function recordPayment(p: Record<string, any>) {
  const svc = supabaseService()
  const { data, error } = await svc.rpc('eb_record_payment', { p })
  if (error) throw new Error(error.message)
  if (p.kind === 'once') {
    const { data: s } = await svc.from('eb_shop').select('autopay_subscription,autopay_status').eq('id', p.shop_id).single()
    if (s?.autopay_subscription && ['active', 'authenticated', 'created'].includes(s.autopay_status)) {
      const sub = await rzp('GET', `/subscriptions/${s.autopay_subscription}`).catch(() => null)
      const n = sub?.notes ?? {}
      if (n.plan !== p.plan || n.period !== p.period || Number(n.extra ?? 0) !== Number(p.extra_branches ?? 0)) {
        await rzp('POST', `/subscriptions/${s.autopay_subscription}/cancel`, { cancel_at_cycle_end: 0 }).catch(() => null)
        await svc.from('eb_shop').update({ autopay_status: 'cancelled' }).eq('id', p.shop_id)
        return { ...(data as object), autopay_stopped: true }
      }
    }
  }
  return data
}
