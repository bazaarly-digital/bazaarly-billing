import bwip from 'bwip-js/node'
import { headers } from 'next/headers'
export function qrSvg(text: string, size: number) {
  return bwip.toSVG({ bcid: 'qrcode', text, scale: 3, paddingwidth: 0, paddingheight: 0 }).replace('<svg ', `<svg width="${size}" height="${size}" `)
}
// The app's own address, as the browser reached it
export function baseUrl() {
  const h = headers()
  const host = h.get('x-forwarded-host') ?? h.get('host') ?? 'localhost:3200'
  const proto = h.get('x-forwarded-proto') ?? (host.startsWith('localhost') ? 'http' : 'https')
  return `${proto}://${host}`
}
