import Link from 'next/link'
import { F, LegalPage } from '@/components/Legal'
import { BUSINESS, PROCESSORS } from '@/lib/legal'

export const metadata = { title: 'Privacy Policy · Ease Bill' }

// Draft for a lawyer to check (decision 122). Written for India's Digital Personal Data Protection Act, 2023.
export default function Privacy() {
  const B = BUSINESS
  return <LegalPage title="Privacy Policy">
    <p>This policy explains what personal data Ease Bill handles, why, who else sees it, how long it is kept, and the rights people have. Ease Bill is run by {B.tradeName}, <F v={B.legalForm} what="legal form and owner's name" />, <F v={B.address} what="registered address" /> (&quot;Bazaarly&quot;, &quot;we&quot;).</p>

    <h2>1. Two kinds of data, two roles</h2>
    <ul>
      <li><b>Your shop&apos;s records about its customers</b>, such as names, mobile numbers, addresses, GSTIN, purchases, old gold, scheme payments and dues. The <b>shop</b> decides what to collect and why, so the shop is responsible for this data (the &quot;Data Fiduciary&quot; under the law). Bazaarly stores and processes it only on the shop&apos;s behalf and on its instructions, to run Ease Bill (a &quot;Data Processor&quot;). We never sell it, never use it for our own marketing, and never contact a shop&apos;s customers.</li>
      <li><b>Data about the shop&apos;s own account</b>: the owner&apos;s and staff names and mobile numbers or emails, the shop&apos;s details (name, address, GSTIN, PAN, UPI ID), plan and payments, and records of sign-ins and actions in the app. For this data Bazaarly is responsible.</li>
    </ul>
    <p><b>If you are a customer of a shop</b> and want to see, correct or delete your details, please ask the shop first; they control their records. If you cannot reach the shop, contact our grievance officer (section 8) and we will pass your request on and help.</p>

    <h2>2. What we collect about the shop&apos;s account, and why</h2>
    <ul>
      <li><b>Mobile number or email and name</b> of the owner and staff: to sign in (by one-time code or password), to show who did what in the activity log, and to send sign-in codes and plan reminders by SMS.</li>
      <li><b>Shop details</b>: to print on the shop&apos;s bills and receipts.</li>
      <li><b>Plan and payments</b>: to run the plan and keep accounts. Card and UPI details are handled by Razorpay; Ease Bill never sees card numbers or UPI PINs.</li>
      <li><b>Activity and technical records</b> (what was changed, by which login, and when; basic server logs): to keep the shop&apos;s own audit trail, to keep the service secure, and to fix problems.</li>
    </ul>
    <p>We use this data only to provide Ease Bill, support the shop, keep it secure, and meet legal duties. We do not sell data, and Ease Bill shows no advertising.</p>

    <h2>3. Who else handles the data</h2>
    <p>We use these companies to run Ease Bill. Each handles data only to provide its service to us, under its own security and privacy terms:</p>
    <table className="t" style={{ margin: '8px 0 12px' }}><thead><tr><th>Company</th><th>What for</th></tr></thead>
      <tbody>{PROCESSORS.map((p) => <tr key={p.name}><td>{p.name}</td><td>{p.what}</td></tr>)}</tbody></table>
    <p>Some of these companies may process data on servers outside India. We may also share data when the law requires it, for example with a court or a government authority acting under law.</p>

    <h2>4. Who at Bazaarly can see a shop&apos;s records</h2>
    <p>Bazaarly&apos;s control centre shows each shop&apos;s name, owner name and mobile, plan, payments, the number of staff, branches and bills, and Bazaarly&apos;s own notes. It does <b>not</b> show the shop&apos;s bills or customers. Bazaarly can see those only when the owner turns on &quot;Let Bazaarly help&quot;: for 24 hours, view only unless the owner allows changes, stoppable at any time, and recorded in the shop&apos;s activity log. Technical staff may also reach data when needed to restore a backup or fix a fault.</p>

    <h2>5. How long data is kept</h2>
    <ul>
      <li>While the shop&apos;s trial or plan is running, all its data is kept.</li>
      <li>If the trial or plan ends and is not renewed, the shop stays read-only for <b>6 months</b>. 30 days before the end of that time, we send an SMS to the owner. After that, a person at Bazaarly deletes the shop&apos;s data: its bills, customers, stock, staff logins and activity. This cannot be undone.</li>
      <li>We keep <b>payment receipts</b> (with the shop&apos;s name) for <b>8 years</b>, because accounts law requires it, and the mobile number that used a free trial, so the trial is not taken twice.</li>
      <li>Backups are replaced on a rolling basis, so deleted data also disappears from backups after a short time.</li>
      <li>An owner can ask us to delete the shop&apos;s data sooner (section 7).</li>
    </ul>

    <h2>6. Keeping data safe</h2>
    <p>Each shop&apos;s data is kept apart from other shops&apos; data by rules in the database itself, so one shop&apos;s logins cannot read another shop&apos;s records. Connections are encrypted (HTTPS). Sign-in is by one-time code or password. Every change is recorded in the activity log. No system is perfectly secure; if a personal data breach happens that affects you, we will tell the affected shops and the Data Protection Board of India as the law requires.</p>

    <h2>7. Your rights</h2>
    <p>Under the Digital Personal Data Protection Act, 2023, you can ask us for a summary of the personal data we hold about you and how it is used, ask us to correct, complete, update or delete it, name someone to act for you if you die or cannot act yourself, and make a complaint (grievance). Staff can ask the shop owner, or us. We will reply as soon as we can, within the time the law sets. If you are not satisfied with our answer, you can complain to the Data Protection Board of India.</p>

    <h2>8. Grievance officer and contact</h2>
    <p>Grievance officer: <F v={B.grievanceName} what="grievance officer's name" />, email <F v={B.grievanceEmail} what="grievance officer's email" />, {B.tradeName}, <F v={B.address} what="registered address" />. Other ways to reach us are on the <Link href="/contact">Contact</Link> page.</p>

    <h2>9. Cookies</h2>
    <p>Ease Bill uses only the cookies needed to keep you signed in. There are no advertising or tracking cookies.</p>

    <h2>10. Children</h2>
    <p>Ease Bill is for businesses. It is not meant for anyone under 18, and logins are not given to children.</p>

    <h2>11. Changes</h2>
    <p>We may update this policy. When a change matters, the owner is asked to agree to the new version in the app. The date at the top shows the current version.</p>
  </LegalPage>
}
