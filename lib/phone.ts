// Indian mobile numbers: accepts 98765 43210, 098765..., +91 98765..., 91 98765...
// Returns +91XXXXXXXXXX, or null if it is not a valid 10-digit mobile starting 6–9.
export function toMobile(input: string): string | null {
  let d = (input || '').replace(/\D/g, '')
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2)
  else if (d.length === 11 && d.startsWith('0')) d = d.slice(1)
  return /^[6-9]\d{9}$/.test(d) ? '+91' + d : null
}
// For display: 98765 43210
export function showMobile(stored?: string | null): string {
  const d = (stored || '').replace(/\D/g, '')
  if (d.length === 12 && d.startsWith('91')) return `${d.slice(2, 7)} ${d.slice(7)}`
  return stored || ''
}
