import { Link } from 'react-router-dom'

const sections = [
  { label: 'Enquiries', path: '/admin/panel' },
  { label: 'Guests', path: '/admin/panel/guests' },
  { label: 'Bookings', path: '/admin/panel/bookings' },
  { label: 'Itineraries', path: '/admin/panel/itineraries' },
  { label: 'Payments', path: '/admin/panel/payments' },
  { label: 'Reviews', path: '/admin/panel/reviews' },
  { label: 'Hotels', path: '/admin/panel/hotels' },
  { label: 'Drivers', path: '/admin/panel/drivers' },
  { label: 'Businesses', path: '/admin/panel/businesses' },
  { label: 'Setup', path: '/admin/panel/setup' },
] as const

export default function AdminSectionNav({ current }: { current: typeof sections[number]['label'] }) {
  return <nav className="admin-section-nav" aria-label="Owner sections">{sections.map((section) => section.label === current
    ? <span key={section.path} aria-current="page">{section.label}</span>
    : <Link key={section.path} to={section.path}>{section.label}</Link>)}</nav>
}