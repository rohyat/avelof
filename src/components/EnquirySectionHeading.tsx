import type { LucideIcon } from 'lucide-react'

export default function EnquirySectionHeading({ icon: Icon, children }: { icon: LucideIcon; children: string }) {
  return <div className="enquiry-section-heading"><Icon size={18} aria-hidden="true" /><span>{children}</span></div>
}
