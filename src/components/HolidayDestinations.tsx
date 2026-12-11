import type { CSSProperties } from 'react'
import { Landmark, Mountain, Sailboat, Snowflake, Waves } from 'lucide-react'
import { Link } from 'react-router-dom'

const himachalPlaces = [
  { name: 'Spiti', Icon: Mountain },
  { name: 'Manali', Icon: Waves },
  { name: 'Shimla', Icon: Landmark },
] as const

export default function HolidayDestinations({ destination }: { destination: 'kashmir' | 'ladakh' }) {
  return <nav className="home-destinations page-width" aria-label="Holiday destinations">
    <div className="home-destination-grid home-destination-grid-wide">
      <Link className="home-destination-card" to="/" aria-current={destination === 'kashmir' ? 'page' : undefined}><span className="home-destination-icon"><Sailboat size={26} aria-hidden="true" /></span><span className="home-destination-name">Kashmir</span></Link>
      <Link className="home-destination-card" to="/ladakh" aria-current={destination === 'ladakh' ? 'page' : undefined}><span className="home-destination-icon"><Mountain size={26} aria-hidden="true" /></span><span className="home-destination-name">Ladakh</span></Link>
      <span className="home-destination-card home-destination-card-himachal" aria-disabled="true">
        <small className="home-destination-coming-soon">COMING SOON</small>
        <span className="home-destination-icon"><Snowflake size={26} aria-hidden="true" /></span><span className="home-destination-name">Himachal</span>
        <span className="home-destination-place" aria-label="Himachal places" aria-disabled="true">{himachalPlaces.map(({ name, Icon }, index) => <span className="home-destination-place-item" style={{ '--place-delay': `${index * 2.2}s` } as CSSProperties} key={name}><Icon size={13} aria-hidden="true" /><span>{name}</span></span>)}</span>
      </span>
    </div>
  </nav>
}
