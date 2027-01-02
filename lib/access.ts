import { supabaseServer } from './supabase-server'

export type Access = { plan: 'trial' | 'starter' | 'standard' | 'pro'; period: 'month' | 'year' | null; extra_branches: number; ends_at: string | null; days_left: number; read_only: boolean;
  branch_limit: number; staff_limit: number | null; staff_count: number; autopay: boolean; autopay_status: string | null; next_plan: string | null; next_starts_at: string | null
  paused: boolean; paused_message: string | null; help_until: string | null; help_can_edit: boolean; is_support: boolean
  terms_ok: boolean; delete_after: string | null }

// The shop's plan and whether it can still make bills (decision 112)
export async function loadAccess(): Promise<Access | null> {
  const { data } = await supabaseServer().rpc('eb_access')
  return (data as Access) ?? null
}

export const PLAN_LABEL = { trial: 'Free trial', starter: 'Starter', standard: 'Standard', pro: 'Pro' } as const
export const dateIN = (x: string | null) => x ? new Date(x).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric' }) : ''
