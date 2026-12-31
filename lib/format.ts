export const inr = (n: number, dp = 0) =>
  '₹' + n.toLocaleString('en-IN', { minimumFractionDigits: dp, maximumFractionDigits: dp })
export const metalName = (m: string) => m.charAt(0).toUpperCase() + m.slice(1)
export const purityName = (p: { metal: string; code: string }) => `${metalName(p.metal)} ${p.code}`
