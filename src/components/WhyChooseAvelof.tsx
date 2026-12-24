import { useEffect, useState } from 'react'
import type { LucideIcon } from 'lucide-react'
import { BedDouble, CircleCheck, Compass, CreditCard, Phone, ShieldCheck } from 'lucide-react'

const reasons: { icon: LucideIcon; title: string; text: string }[] = [
  { icon: Compass, title: 'Born and rooted in Kashmir', text: 'Local knowledge, built by people who call the valley home.' },
  { icon: CircleCheck, title: 'No hidden charges', text: 'Clear inclusions and exclusions, explained upfront.' },
  { icon: Phone, title: '24/7 support', text: 'A reachable local team before and during your trip.' },
  { icon: ShieldCheck, title: 'Your safety first', text: 'Routes, weather and activities checked with care.' },
  { icon: CreditCard, title: '20% advance', text: '80% after the trip, with payment terms visible.' },
  { icon: BedDouble, title: 'Exact hotel names before you book', text: 'Check the property and amenities before you confirm.' },
]

export default function WhyChooseAvelof() {
  const [activeReason, setActiveReason] = useState(0)

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const timer = window.setInterval(() => setActiveReason((current) => (current + 1) % reasons.length), 2000)
    return () => window.clearInterval(timer)
  }, [])

  return <section className="reasons-band" id="why-choose">
    <div className="page-width reasons-strip">
      <p className="reasons-label">Why choose AVELOF</p>
      <div className="reason-grid">
        {reasons.map((reason, index) => {
          const Icon = reason.icon
          return <article key={reason.title} className={index === activeReason ? 'is-active' : undefined}><span><Icon size={20} aria-hidden="true" /></span><div><h3>{reason.title}</h3><p>{reason.text}</p></div></article>
        })}
      </div>
      <div className="reason-dots" role="group" aria-label="Choose a reason to view">
        {reasons.map((reason, index) => <button key={reason.title} type="button" aria-label={`Show ${reason.title}`} aria-current={index === activeReason} onClick={() => setActiveReason(index)} />)}
      </div>
    </div>
  </section>
}
