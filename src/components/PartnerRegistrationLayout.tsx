import type { ReactNode } from 'react'
import { Building2, CarFront, ClipboardCheck, FileImage, ShieldCheck } from 'lucide-react'
import { Link } from 'react-router-dom'
import BackButton from './BackButton'

export default function PartnerRegistrationLayout({ kind, children, editing = false }: { kind: 'hotel' | 'driver'; children: ReactNode; editing?: boolean }) {
  const hotel = kind === 'hotel'
  const Icon = hotel ? Building2 : CarFront
  return <section className="enquiry-access-page page-width partner-registration-page">
    <div className="partner-back-link page-back-line"><BackButton /><Link className="text-link" to="/partners">Partner with AVELOF</Link></div>
    <header className="partner-registration-hero">
      <div>
        <h1>{editing ? hotel ? 'Edit your hotel or houseboat' : 'Edit your driver registration' : hotel ? 'Register your hotel or houseboat' : 'Register as a driver'}</h1>
        {editing && <p>Update your details and submit them for review. Saving hides your listing until AVELOF approves the changes.</p>}
        <span className="partner-review-badge"><ShieldCheck size={16} /> Reviewed before going live</span>
      </div>
      <span className="partner-hero-icon"><Icon size={64} strokeWidth={1.25} aria-hidden="true" /></span>
    </header>
    <div className="partner-registration-layout">
      <aside className="partner-registration-guide" aria-label="Registration guide">
        <p className="eyebrow">A simple start</p><h2>Your next chapter, with AVELOF.</h2>
        <ol>
          <li><span><Icon size={19} aria-hidden="true" /></span><div><h3>Introduce {hotel ? 'your property' : 'yourself'}</h3><p>{hotel ? 'Share a few details about your hotel or houseboat. No prices needed.' : 'Add your contact, licence and vehicle details. No driver price is needed.'}</p></div></li>
          <li><span><FileImage size={19} aria-hidden="true" /></span><div><h3>Add {hotel ? 'your photos' : 'a portrait'}</h3><p>{hotel ? 'Choose up to five photos that show your property at its best.' : 'Upload one clear photo of yourself.'}</p></div></li>
          <li><span><ClipboardCheck size={19} aria-hidden="true" /></span><div><h3>Leave the review to us</h3><p>Save your registration ID and status code. Your listing goes live only after approval.</p></div></li>
        </ol>
        <div className="partner-privacy-note"><ShieldCheck size={20} aria-hidden="true" /><p>{hotel ? 'Your phone number will not be displayed publicly.' : 'Your age and full contact details stay private. Phone and licence numbers are masked in approved listings.'}</p></div>
      </aside>
      <div className="partner-registration-content">{children}</div>
    </div>
  </section>
}
