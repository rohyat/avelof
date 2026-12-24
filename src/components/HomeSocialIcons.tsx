import { Mail } from 'lucide-react'
import { business } from '../config'
import { createWhatsAppUrl } from '../services/bookingService'
import WhatsAppIcon from './WhatsAppIcon'

export default function HomeSocialIcons({ region }: { region: string }) {
  return <nav className="home-social-icons" aria-label="Follow and message AVELOF">
    <a href={createWhatsAppUrl(`Hello AVELOF, I would like help planning my ${region} journey.`)} target="_blank" rel="noopener noreferrer" aria-label="Chat with AVELOF on WhatsApp" title="WhatsApp"><WhatsAppIcon size={20} /></a>
    <a href={business.instagram} target="_blank" rel="noopener noreferrer" aria-label="Follow AVELOF on Instagram" title="Instagram"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" focusable="false"><rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" /><circle cx="17.5" cy="6.5" r="0.8" fill="currentColor" /></svg></a>
    <a href={business.facebook} target="_blank" rel="noopener noreferrer" aria-label="Follow AVELOF on Facebook" title="Facebook"><svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false"><path d="M13.5 22v-8h2.7l.4-3.2h-3.1V8.8c0-.9.3-1.5 1.6-1.5h1.6V4.4c-.3 0-1.3-.1-2.4-.1-2.4 0-4 1.4-4 4.1v2.4H7.6V14h2.7v8z" /></svg></a>
    <a href={`mailto:${business.email}`} aria-label={`Email AVELOF at ${business.email}`} title="Email"><Mail size={20} aria-hidden="true" focusable="false" /></a>
  </nav>
}
