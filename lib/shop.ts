// The shop's details as a branch prints them: the branch's own address, phone, GSTIN and
// state where it has them, otherwise the shop's (decision 109). Same rule as eb_apply_branch.
export function withBranch(shop: any, branch: any) {
  if (!shop || !branch) return shop
  const pick = (k: string) => branch[k] ?? shop[k]
  return { ...shop, address: pick('address'), phone: pick('phone'), gstin: pick('gstin'), state_name: pick('state_name'), state_code: pick('state_code'),
           bill_prefix: pick('bill_prefix'), branch_name: branch.name }
}
