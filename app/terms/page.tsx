import Link from 'next/link'
import { F, LegalPage } from '@/components/Legal'
import { BUSINESS } from '@/lib/legal'

export const metadata = { title: 'Terms of Service · Ease Bill' }

// Draft for a lawyer to check (decision 122)
export default function Terms() {
  const B = BUSINESS
  return <LegalPage title="Terms of Service">
    <p>These terms are an agreement between the shop that uses Ease Bill (&quot;you&quot;, &quot;the shop&quot;) and {B.tradeName}, <F v={B.legalForm} what="legal form and owner's name" />, with its address at <F v={B.address} what="registered address" /> (&quot;Bazaarly&quot;, &quot;we&quot;). By ticking &quot;I agree&quot; when you start your free trial, or when asked in the app, you accept them for your shop. Please also read our <Link href="/privacy">Privacy Policy</Link> and <Link href="/refunds">Refund Policy</Link>, which are part of these terms.</p>

    <h2>1. What Ease Bill is</h2>
    <p>Ease Bill is online billing software for shops. It lets you make bills and estimates, keep stock, customers, old gold and schemes, close the day, see reports, and give logins to your staff. It works in a web browser and needs an internet connection.</p>
    <p>Ease Bill is a tool. <b>You are responsible for your own business</b>: the prices, rates, taxes and details on your bills, your GST registration and returns, your hallmarking and HUID records, and every other law that applies to your shop. Ease Bill works out totals and taxes from what you enter; please check your bills, and ask your accountant if you are unsure. Bazaarly does not give tax, legal or accounting advice.</p>

    <h2>2. Your account and logins</h2>
    <ul>
      <li>The person who starts the free trial is the shop&apos;s <b>owner</b> on Ease Bill. The owner can add staff and decide what they can do.</li>
      <li>Keep your mobile phone, sign-in codes and passwords private. Everything done with your shop&apos;s logins counts as done by your shop. Tell us at once if you think someone else has used them.</li>
      <li>Give correct details about your shop. Each mobile number can start one free trial.</li>
    </ul>

    <h2>3. Free trial, plans and payment</h2>
    <ul>
      <li>A new shop gets a <b>7-day free trial</b> with every feature. No card is needed.</li>
      <li>After that you choose a plan. Plans and prices are shown on the Plan page in the app. Every plan has every feature; plans differ by the number of staff logins and branches. You can pay monthly, or yearly at the price of 10 months.</li>
      <li>You can pay once (&quot;Pay now&quot;) or set up <b>auto-pay</b> through Razorpay by UPI AutoPay or card. With auto-pay, the same plan is charged at the start of each period until you turn auto-pay off, which you can do any time on the Plan page.</li>
      <li>Moving to a higher plan starts at once, and the unused part of your current plan is taken off the price. A lower plan starts when your current period ends.</li>
      <li>You can also pay Bazaarly directly (cash, bank transfer or UPI). You get the same receipt.</li>
      <li>Bazaarly is not registered for GST at present, so no GST is charged; each payment gets a receipt, not a tax invoice. If this changes, we will tell you before it affects your price.</li>
      <li>We may change plan prices. A new price applies from your next period after we tell you, never to time you have already paid for.</li>
      <li>Refunds are covered by the <Link href="/refunds">Refund Policy</Link>.</li>
    </ul>

    <h2>4. Delivery of the service</h2>
    <p>Ease Bill is delivered online. Your shop can use it as soon as the free trial starts or a payment is confirmed; nothing is shipped. Payment receipts appear on the Plan page.</p>

    <h2>5. When a trial or plan ends</h2>
    <ul>
      <li>If your trial or plan ends and is not renewed, your shop becomes <b>read-only</b>: you can still see, print and download your bills and reports, but you cannot make new bills or changes until you pay.</li>
      <li>If you do not renew within <b>6 months</b>, your shop&apos;s data may be deleted. We send an SMS to the owner&apos;s mobile 30 days before. Deletion is done by a person at Bazaarly, not automatically, and cannot be undone. Download anything you need before then. We keep payment receipts for 8 years because the law requires it.</li>
    </ul>

    <h2>6. Your data</h2>
    <ul>
      <li>Your shop&apos;s data (bills, customers, stock and so on) belongs to your shop. We store and process it only to run Ease Bill for you, as explained in the <Link href="/privacy">Privacy Policy</Link>.</li>
      <li>Your shop decides what customer details to collect and must have a lawful reason to collect them, as India&apos;s Digital Personal Data Protection Act, 2023 requires.</li>
      <li>You can download your bills and reports at any time.</li>
      <li><b>Bazaarly does not open your shop in Ease Bill</b>, except when the owner turns on &quot;Let Bazaarly help&quot; in Settings. That lasts 24 hours, is view only unless the owner also allows changes, can be stopped by the owner at any time, and everything Bazaarly does is recorded in your activity log.</li>
    </ul>

    <h2>7. Fair use</h2>
    <p>Do not use Ease Bill for anything unlawful, to make false bills, to try to see another shop&apos;s data, to overload or attack the service, or to copy or resell it. If a shop does, or if a payment is in dispute, Bazaarly may <b>pause</b> the shop. A paused shop becomes read-only and sees a message from us; nothing is deleted. We will tell you why and how to sort it out.</p>

    <h2>8. Availability and backups</h2>
    <p>We work to keep Ease Bill running at all times and keep regular backups, but it can sometimes be slow or unavailable, for example during maintenance, internet problems or failures at the companies we use. Keep a way to make a bill by hand for such times. Features may change as we improve Ease Bill; we will not remove a main feature your plan includes without telling you first.</p>

    <h2>9. Our responsibility</h2>
    <p>Ease Bill is provided &quot;as is&quot;. As far as the law allows, Bazaarly is not responsible for indirect losses such as lost sales, lost profit or tax penalties, and Bazaarly&apos;s total responsibility for any claim is limited to the amount your shop paid Bazaarly for Ease Bill in the 12 months before the claim. Nothing here limits any right you have that the law does not allow to be limited.</p>

    <h2>10. Ending these terms</h2>
    <p>You can stop using Ease Bill at any time: turn off auto-pay and do not renew. Bazaarly can end the service for a shop that seriously breaks these terms, after telling the owner. Sections 5, 6 and 9 continue after the terms end.</p>

    <h2>11. Changes to these terms</h2>
    <p>We may update these terms. When a change matters for you, the owner is asked to agree to the new version in the app before continuing. The date at the top shows the current version.</p>

    <h2>12. Law and disputes</h2>
    <p>These terms follow the laws of India. Please contact us first (see <Link href="/contact">Contact</Link>); most problems can be fixed quickly. Any dispute that cannot be settled will be decided by the courts in Bengaluru, Karnataka.</p>

    <h2>13. Contact and grievances</h2>
    <p>Support: <F v={B.supportPhone} what="support phone" />, <F v={B.supportEmail} what="support email" />. Grievance officer: <F v={B.grievanceName} what="grievance officer's name" />, <F v={B.grievanceEmail} what="grievance officer's email" />. More on the <Link href="/contact">Contact</Link> page.</p>
  </LegalPage>
}
