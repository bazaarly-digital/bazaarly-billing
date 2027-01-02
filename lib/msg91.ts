// Sends one SMS through MSG91's Flow API, using a DLT-approved template and its variables.
export async function msg91Send(template: string | undefined, mobile: string, vars: Record<string, string>): Promise<boolean> {
  const key = process.env.MSG91_AUTH_KEY
  if (!key || !template) return false
  const r = await fetch(process.env.MSG91_URL || 'https://control.msg91.com/api/v5/flow', {
    method: 'POST', headers: { authkey: key, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ template_id: template, short_url: '0', recipients: [{ mobiles: mobile.replace(/\D/g, ''), ...vars }] }),
  }).catch(() => null)
  if (!r || !r.ok) return false
  const res = await r.json().catch(() => ({}))
  return res?.type !== 'error'
}
