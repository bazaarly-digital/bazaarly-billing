import Link from 'next/link'
import { F, LegalPage } from '@/components/Legal'
import { BUSINESS } from '@/lib/legal'

export const metadata = { title: 'Refund and Cancellation Policy · Ease Bill' }

// Decision 122: no refunds of paid time; cancel any time; mistakes are refunded. Draft for a lawyer to check.
export default function Refunds() {
  const B = BUSINESS
  return <LegalPage title="Refund and Cancellation Policy">
    <h2>Try first, free</h2>
    <p>Every new shop gets a 7-day free trial with every feature and no card, so you can check Ease Bill works for you before paying anything.</p>

    <h2>Cancelling</h2>
    <ul>
      <li>You can cancel at any time. If you pay with <b>auto-pay</b>, turn it off on the Plan page (Plan → Turn off auto-pay); no further charges are made. If you pay with Pay now, simply do not renew.</li>
      <li>Your plan keeps working until the end of the time you have paid for. After that your shop becomes read-only, as described in the <Link href="/terms">Terms of Service</Link>.</li>
    </ul>

    <h2>Refunds</h2>
    <ul>
      <li><b>Time you have paid for is not refunded</b>, for monthly or yearly plans, including when you cancel part-way through a period or move to a lower plan (a lower plan starts when the current period ends).</li>
      <li>We <b>will</b> refund a payment made by mistake on our side: if you were charged twice for the same period, if money was taken but your plan was not switched on and we cannot switch it on, or if auto-pay charged you after you had turned it off.</li>
      <li>To ask for such a refund, contact us within 30 days of the payment with the receipt number (BZR/…) or the Razorpay payment details. When we confirm the mistake, we start the refund within 7 working days, to the same UPI, card or bank account it came from. Your bank may take a few more days to show it.</li>
    </ul>

    <h2>Contact</h2>
    <p><F v={B.supportPhone} what="support phone" /> · <F v={B.supportEmail} what="support email" />. More on the <Link href="/contact">Contact</Link> page.</p>
  </LegalPage>
}
