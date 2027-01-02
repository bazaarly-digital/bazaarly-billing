import Link from 'next/link'
import { type Access, dateIN } from '@/lib/access'

// Trial days left (owner), and a read-only notice once the trial or plan has ended (everyone)
export default function PlanBanner({ a, owner }: { a: Access | null; owner: boolean }) {
  if (!a) return null
  if (a.paused) return (
    <div className="banner err" role="alert" style={{ margin: '12px 32px 0' }}>
      <span><b>{a.paused_message || 'This shop is paused by Bazaarly. Please call Bazaarly.'}</b> You can still see and download all your bills and reports, but new bills and changes are paused.</span>
    </div>)
  if (a.read_only) return (
    <div className="banner err" role="alert" style={{ margin: '12px 32px 0' }}>
      <span><b>{a.plan === 'trial' ? `Your free trial ended on ${dateIN(a.ends_at)}.` : `Your plan ended on ${dateIN(a.ends_at)}.`}</b> You can still see and download all your bills and reports, but new bills and changes are paused. {owner ? <Link href="/plans">Choose a plan</Link> : 'Please tell the owner.'}{a.delete_after && <><br /><b>If the shop is not renewed, its data may be deleted after {dateIN(a.delete_after)}.</b> Download anything you need before then.</>}</span>
    </div>)
  if (owner && a.plan === 'trial') return (
    <div className="banner warn" style={{ margin: '12px 32px 0' }}>
      <span><b>Free trial: {a.days_left} day{a.days_left === 1 ? '' : 's'} left</b> (until {dateIN(a.ends_at)}). Every Pro feature is included. <Link href="/plans">See plans</Link></span>
    </div>)
  if (owner && a.autopay_status === 'halted') return (
    <div className="banner err" style={{ margin: '12px 32px 0' }}><span><b>Auto-pay could not charge your plan.</b> Billing works until {dateIN(a.ends_at)}. <Link href="/plans">Pay now or set up auto-pay again</Link></span></div>)
  if (owner && a.days_left <= 7) return (
    <div className="banner warn" style={{ margin: '12px 32px 0' }}><span>{a.autopay ? `Your plan renews automatically on ${dateIN(a.ends_at)}.` : <><b>Your plan ends on {dateIN(a.ends_at)}</b> ({a.days_left} day{a.days_left === 1 ? '' : 's'} left). <Link href="/plans">Renew now</Link></>}</span></div>)
  return null
}
