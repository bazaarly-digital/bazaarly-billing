'use client'
import { supabaseBrowser } from '@/lib/supabase-browser'
import type { Branch } from '@/lib/branch'

// Shop name, and the branch: owners and all-branch managers can switch, or look at "All branches".
export default function BranchSwitch({ shopName, list, current, canAll, branchCount }: { shopName: string; list: Branch[]; current: Branch | null; canAll: boolean; branchCount: number }) {
  const many = branchCount > 1
  return (
    <div className="shop" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <span>{shopName}</span>
      {many && canAll && list.length > 1 && (
        <select aria-label="Branch" value={current?.branch_id ?? ''} style={{ background: 'transparent', color: 'inherit', border: '1px solid rgba(255,255,255,.3)', borderRadius: 8, padding: '4px 8px' }}
          onChange={async (e) => { const { error } = await supabaseBrowser().rpc('eb_set_branch', { p_branch: e.target.value || null }); if (error) alert(error.message); else window.location.reload() }}>
          {list.map((b) => <option key={b.branch_id} value={b.branch_id} style={{ color: '#000' }}>{b.name}</option>)}
          <option value="" style={{ color: '#000' }}>All branches</option>
        </select>)}
      {many && !(canAll && list.length > 1) && current && <span aria-label="Branch">· {current.name}</span>}
    </div>
  )
}
