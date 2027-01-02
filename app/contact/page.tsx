import { F, LegalPage } from '@/components/Legal'
import { BUSINESS } from '@/lib/legal'

export const metadata = { title: 'Contact · Ease Bill' }

export default function Contact() {
  const B = BUSINESS
  return <LegalPage title="Contact us">
    <div className="card" style={{ marginBottom: 16 }}>
      <p style={{ margin: 0 }}><b>{B.tradeName}</b><br /><F v={B.legalForm} what="legal form and owner's name" /><br /><F v={B.address} what="registered address" /></p>
    </div>
    <h2>Help with Ease Bill</h2>
    <p>Phone / WhatsApp: <F v={B.supportPhone} what="support phone" /><br />Email: <F v={B.supportEmail} what="support email" /><br />Hours: {B.hours}</p>
    <p>If we need to look at your shop to help, the owner can turn on <b>Let Bazaarly help</b> in Ease Bill → Settings for 24 hours.</p>
    <h2>Grievance officer</h2>
    <p>For complaints about Ease Bill or about personal data (Digital Personal Data Protection Act, 2023):<br />
      <F v={B.grievanceName} what="grievance officer's name" /><br />Email: <F v={B.grievanceEmail} what="grievance officer's email" /></p>
  </LegalPage>
}
