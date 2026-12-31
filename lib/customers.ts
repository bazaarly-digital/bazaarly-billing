export type Tier = { name: string; min_spend: number }
// The highest tier whose spend the customer has reached in the last 12 months
export function tierFor(spend12m: number, tiers: Tier[] | null | undefined): string | null {
  const t = [...(tiers ?? [])].sort((a, b) => Number(b.min_spend) - Number(a.min_spend)).find((x) => Number(spend12m) >= Number(x.min_spend))
  return t?.name ?? null
}
export const METHOD_LABEL: Record<string, string> = { cash: 'Cash', upi: 'UPI', card: 'Card', bank: 'Bank', old_gold: 'Old gold', scheme: 'Scheme', points: 'Points', dues: 'Dues (pay later)' }
