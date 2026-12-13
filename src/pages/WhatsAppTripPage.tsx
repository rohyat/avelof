import { useEffect, useRef, useState } from 'react'
import type { MouseEvent } from 'react'
import { ArrowRight, Check, MapPin, Minus, Plus, Sparkles } from 'lucide-react'
import SiteHeader from '../components/SiteHeader'
import { destinationOptions } from '../data/destinationOptions'
import { tripPlacePhotoOverrides, tripStayStyles, whatsappCabOptions, whatsappVehiclesForTravellers } from '../data/whatsappTrip'
import { formatTripMonth, formatWhatsAppTrip, whatsAppTripUrl, type WhatsAppTrip } from '../services/whatsappTrip'
import './whatsappTrip.css'

const featuredPlaceIds = ['srinagar', 'gulmarg', 'pahalgam', 'sonamarg']
const featuredPlaces = featuredPlaceIds.flatMap((id) => destinationOptions.filter((place) => place.id === id))
const morePlaces = destinationOptions.filter((place) => !featuredPlaceIds.includes(place.id))
const initialTrip: WhatsAppTrip = {
  startDate: '', endDate: '', dateChoice: '', adults: 2, children: 0, youngChildren: 0,
  placeIds: ['srinagar'], stay: '', vehicleId: '', unionCabIds: [], notes: '',
}

function todayValue() {
  const date = new Date()
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function upcomingMonths() {
  const today = new Date()
  return Array.from({ length: 6 }, (_, index) => {
    const date = new Date(today.getFullYear(), today.getMonth() + index, 1)
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
  })
}

function toggle(values: string[], id: string) {
  return values.includes(id) ? values.filter((value) => value !== id) : [...values, id]
}

export default function WhatsAppTripPage() {
  const [trip, setTrip] = useState(initialTrip)
  const [showMorePlaces, setShowMorePlaces] = useState(false)
  const [error, setError] = useState<'dates' | 'travellers' | 'stays' | ''>('')
  const errorRef = useRef<HTMLParagraphElement>(null)
  const selectedPlaces = destinationOptions.filter((option) => trip.placeIds.includes(option.id))
  const totalTravellers = trip.adults + trip.children + trip.youngChildren
  const availableCabs = whatsappCabOptions(trip.placeIds)
  const availableVehicles = whatsappVehiclesForTravellers(totalTravellers)
  const validDates = !!trip.dateChoice && (trip.dateChoice !== 'exact' || !!trip.startDate && !!trip.endDate && trip.startDate >= todayValue() && trip.endDate >= trip.startDate)
  const validTravellers = trip.adults >= 1 && trip.children >= 0 && trip.youngChildren >= 0 && totalTravellers <= 100
  const validTrip = validDates && validTravellers && !!trip.stay

  useEffect(() => { document.title = 'Plan your Kashmir trip on WhatsApp | AVELOF' }, [])

  function goToSection(id: string) {
    document.getElementById(id)?.scrollIntoView({
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      block: 'start',
    })
  }

  function changeExactDate(field: 'startDate' | 'endDate', value: string) {
    const updated = { ...trip, [field]: value }
    setTrip(updated)
    if (error === 'dates') setError('')
    if (updated.startDate && updated.endDate && updated.startDate >= todayValue() && updated.endDate >= updated.startDate) {
      goToSection('trip-travellers')
    }
  }

  function togglePlace(id: string) {
    setTrip((current) => {
      const placeIds = toggle(current.placeIds, id)
      return { ...current, placeIds, unionCabIds: current.unionCabIds.filter((cabId) => whatsappCabOptions(placeIds).some((cab) => cab.id === cabId)) }
    })
  }

  function changeTravellerCount(field: 'adults' | 'children' | 'youngChildren', change: number) {
    setTrip((current) => {
      const count = current[field] + change
      const total = current.adults + current.children + current.youngChildren + change
      if (count < (field === 'adults' ? 1 : 0) || total > 100) return current
      const vehicleId = whatsappVehiclesForTravellers(total).some((car) => car.id === current.vehicleId) ? current.vehicleId : ''
      return { ...current, [field]: count, vehicleId }
    })
    if (error === 'travellers') setError('')
  }

  function validateSend(event: MouseEvent<HTMLAnchorElement>) {
    if (validTrip) return
    event.preventDefault()
    setError(!validDates ? 'dates' : !validTravellers ? 'travellers' : 'stays')
    requestAnimationFrame(() => errorRef.current?.focus())
  }

  return <main className="wa-trip">
    <SiteHeader />
    <div className="wa-trip-shell">
      <div className="wa-trip-content">
        <section className="wa-trip-section" aria-labelledby="trip-dates">
          <p className="wa-trip-kicker"><Sparkles size={15} /> YOUR TRIP, YOUR WAY</p>
          <h1 id="trip-dates">Select your travel date.</h1>
          <p className="wa-trip-date-instruction">Required: choose a month or exact dates. Next: travellers.</p>
          {error === 'dates' && <p ref={errorRef} tabIndex={-1} className="wa-trip-error" role="alert">Please choose a month or enter valid arrival and departure dates.</p>}
          <div className="wa-trip-months" aria-label="Choose a travel month">
            {upcomingMonths().map((month) => {
              const label = formatTripMonth(month)
              const [monthName, year] = label.split(' ')
              const selected = trip.dateChoice === month
              return <button key={month} type="button" className={`wa-trip-month ${selected ? 'selected' : ''}`} aria-label={label} aria-pressed={selected} onClick={() => { setTrip({ ...trip, dateChoice: month }); setError(''); goToSection('trip-travellers') }}>
                <span className="wa-trip-month-label">{monthName}<small>{year}</small></span>
                <span className="wa-trip-month-indicator" aria-hidden="true">{selected && <Check size={12} />}</span>
              </button>
            })}
          </div>
          <button type="button" className={`wa-trip-exact ${trip.dateChoice === 'exact' ? 'selected' : ''}`} aria-pressed={trip.dateChoice === 'exact'} onClick={() => { setTrip({ ...trip, dateChoice: 'exact' }); setError('') }}>I have exact dates <span>Choose your arrival and departure</span></button>
          {trip.dateChoice === 'exact' && <div className="wa-trip-form wa-trip-dates"><div className="wa-trip-fields">
            <label>Arrival date<input type="date" min={todayValue()} value={trip.startDate} onChange={(event) => changeExactDate('startDate', event.target.value)} /></label>
            <label>Departure date<input type="date" min={trip.startDate || todayValue()} value={trip.endDate} onChange={(event) => changeExactDate('endDate', event.target.value)} /></label>
          </div></div>}
        </section>

        <section className="wa-trip-section" aria-labelledby="trip-travellers">
          <h2 id="trip-travellers">Who's coming along?</h2>
          <p className="wa-trip-intro">Required: include children of all ages. Adjust the two default adults for your group. Next: places.</p>
          {error === 'travellers' && <p ref={errorRef} tabIndex={-1} className="wa-trip-error" role="alert">Please include at least one adult and no more than 100 travellers.</p>}
          <div className="wa-trip-form"><div className="wa-trip-travellers">
            {([
              { field: 'adults', label: 'Adults', age: '15 years and above', min: 1 },
              { field: 'children', label: 'Children', age: '6 to 14 years', min: 0 },
              { field: 'youngChildren', label: 'Children under 6', age: 'Below 6 years', min: 0 },
            ] as const).map(({ field, label, age, min }) => <div className="wa-trip-traveller-row" key={field}>
              <div><strong>{label}</strong><span>{age}</span></div>
              <div className="wa-trip-counter" role="group" aria-label={`${label} count`}>
                <button type="button" aria-label={`Remove ${label}`} disabled={trip[field] <= min} onClick={() => changeTravellerCount(field, -1)}><Minus size={18} aria-hidden="true" /></button>
                <output aria-label={`${label} total`} aria-live="polite">{trip[field]}</output>
                <button type="button" aria-label={`Add ${label}`} disabled={totalTravellers >= 100} onClick={() => changeTravellerCount(field, 1)}><Plus size={18} aria-hidden="true" /></button>
              </div>
            </div>)}
          </div><p className="wa-trip-child-note">Children below 6 years are complimentary.</p></div>
        </section>

        <section className="wa-trip-section" aria-labelledby="trip-places">
          <h2 id="trip-places"><MapPin size={20} /> Where would you love to go?</h2>
          <p className="wa-trip-intro">Optional: tap the places you'd like to visit. You can remove Srinagar or leave all places unselected. Next: stay style.</p>
          <p className="wa-trip-selection" aria-live="polite">{selectedPlaces.length ? `Your places: ${selectedPlaces.map((item) => item.name).join(', ')}` : 'No places added yet'}</p>
          <div className="wa-trip-places" aria-label="Choose places">
            {[...featuredPlaces, ...(showMorePlaces ? morePlaces : [])].map((place) => {
              const selected = trip.placeIds.includes(place.id)
              return <button key={place.id} type="button" className={`wa-trip-place-card ${selected ? 'selected' : ''}`} aria-pressed={selected} onClick={() => togglePlace(place.id)}>
                <img src={tripPlacePhotoOverrides[place.id] ?? place.image} alt="" /><span className="wa-trip-place-card-name">{place.name}</span>
                <span className="wa-trip-place-card-status">{selected ? <><Check size={19} aria-hidden="true" /> Added</> : <><Plus size={19} aria-hidden="true" /> Add</>}</span>
              </button>
            })}
          </div>
          {morePlaces.length > 0 && <button type="button" className="wa-trip-more-places" aria-expanded={showMorePlaces} onClick={() => setShowMorePlaces((shown) => !shown)}>{showMorePlaces ? 'Show fewer places' : 'More places'}</button>}
          <p className="wa-trip-caption">Images are travel inspiration, not necessarily photographs of the named places. Locations and conditions may differ.</p>
          {showMorePlaces && <p className="wa-trip-caption">Manasbal Lake photo: <a href="https://commons.wikimedia.org/wiki/File:Manasbal_Lake_1.jpg" target="_blank" rel="noopener noreferrer">BiyingTram</a> · <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC BY 4.0</a> · resized and displayed cropped.</p>}
        </section>

        <section className="wa-trip-section" aria-labelledby="trip-stays">
          <h2 id="trip-stays">How would you like to stay?</h2>
          <p className="wa-trip-intro">Required: choose one style for your trip. We'll discuss overnight stays with you. Next: vehicle.</p>
          {error === 'stays' && <p ref={errorRef} tabIndex={-1} className="wa-trip-error" role="alert">Please choose a stay option for your trip.</p>}
          <div className="wa-trip-stays">
            {tripStayStyles.map((style) => <button key={style.id} type="button" className={`wa-trip-stay ${style.id === 'premium' ? 'featured' : ''} ${trip.stay === style.id ? 'selected' : ''}`} aria-pressed={trip.stay === style.id} onClick={() => { setTrip({ ...trip, stay: style.id }); setError(''); goToSection('trip-vehicles') }}>
              <img src={style.image} alt="" /><span className="wa-trip-stay-body"><strong>{style.name}</strong><span>{style.description}</span>
                <span className="wa-trip-stars">{style.stars}</span>{style.id === 'premium' && <span className="wa-trip-badge">MOST SELLING</span>}
                <span className="wa-trip-features">{style.features.map((feature) => <span key={feature}><Check size={14} /> {feature}</span>)}</span>
              </span><span className="wa-trip-radio" aria-hidden="true">{trip.stay === style.id && <Check size={15} />}</span>
            </button>)}
          </div>
          <p className="wa-trip-caption">Photos are examples, not the hotel you'll necessarily stay in. Star ranges are preferences; hotel, classification, facilities and availability will be confirmed with you.</p>
        </section>

        <section className="wa-trip-section" aria-labelledby="trip-vehicles">
          <h2 id="trip-vehicles">How would you like to travel?</h2>
          <p className="wa-trip-intro">Optional: choose a vehicle for {totalTravellers} travellers, or let us suggest one for your group and luggage. Next: {availableCabs.length ? 'local rides' : 'review'}.</p>
          <div className="wa-trip-vehicles">
            <button type="button" className={`wa-trip-simple-choice ${trip.vehicleId === '' ? 'selected' : ''}`} aria-pressed={trip.vehicleId === ''} onClick={() => { setTrip({ ...trip, vehicleId: '' }); goToSection(availableCabs.length ? 'trip-cabs' : 'trip-review') }}>Help me choose</button>
            {availableVehicles.map((vehicle) => <button key={vehicle.id} type="button" className={`wa-trip-stay wa-trip-vehicle ${trip.vehicleId === vehicle.id ? 'selected' : ''}`} aria-pressed={trip.vehicleId === vehicle.id} onClick={() => { setTrip({ ...trip, vehicleId: vehicle.id }); goToSection(availableCabs.length ? 'trip-cabs' : 'trip-review') }}>
              <img src={vehicle.image} alt="" /><span className="wa-trip-stay-body"><strong>{vehicle.name}</strong><span>{vehicle.category}</span><span>Up to {vehicle.seats} passengers</span><span>Luggage capacity to be confirmed</span></span>
              <span className="wa-trip-radio" aria-hidden="true">{trip.vehicleId === vehicle.id && <Check size={15} />}</span>
            </button>)}
            {!availableVehicles.length && <p className="wa-trip-empty">Your group may need multiple vehicles. Choose “Help me choose” and we'll discuss options with you.</p>}
          </div>
          <p className="wa-trip-caption">Reference photos only. Vehicle, seating and luggage capacity are subject to confirmation.</p>
          <details className="wa-trip-caption"><summary>Vehicle photo credits</summary><ul>{availableVehicles.filter((car) => car.photoCredit).map((car) => car.photoCredit && <li key={car.id}>{car.name}: <a href={car.photoCredit.source} target="_blank" rel="noopener noreferrer">{car.photoCredit.author}</a> · <a href={car.photoCredit.licenseUrl} target="_blank" rel="noopener noreferrer">{car.photoCredit.license}</a></li>)}</ul></details>
        </section>

        {availableCabs.length > 0 && <section className="wa-trip-section" aria-labelledby="trip-cabs">
          <h2 id="trip-cabs">Local rides</h2>
          <p className="wa-trip-intro">Optional: some routes may need a separate local cab or snow-chain vehicle. Would you like to ask about one? Next: review.</p>
          <div className="wa-trip-options">{availableCabs.map((cab) => <label className="wa-trip-option" key={cab.id}>
            <input type="checkbox" checked={trip.unionCabIds.includes(cab.id)} onChange={() => setTrip({ ...trip, unionCabIds: toggle(trip.unionCabIds, cab.id) })} /><span><strong>{cab.label}</strong><small>{cab.description}</small></span>
          </label>)}</div>
          <p className="wa-trip-caption">Local rules, route access, availability and any extra cost must be confirmed. Selecting a cab does not book it.</p>
        </section>}

        <section className="wa-trip-section" aria-labelledby="trip-review">
          <h2 id="trip-review">Review your requirements</h2>
          {validTrip ? <pre className="wa-trip-summary">{formatWhatsAppTrip(trip)}</pre> : <p className="wa-trip-intro">Choose your dates, traveller counts and stay style to see your message.</p>}
          <label className="wa-trip-notes">Anything else? <span>Optional</span><textarea rows={3} maxLength={500} placeholder="For example: a special occasion or accessibility needs" value={trip.notes} onChange={(event) => setTrip({ ...trip, notes: event.target.value })} /></label>
          <p className="wa-trip-caption">Your answers stay in this page until you open WhatsApp. You must review and tap Send there; this is not a booking confirmation. Please avoid sharing sensitive information.</p>
          <a className="wa-trip-next wa-trip-whatsapp" href={validTrip ? whatsAppTripUrl(trip) : '#trip-review'} target={validTrip ? '_blank' : undefined} rel="noopener noreferrer" onClick={validateSend}>Send your requirements on WhatsApp <ArrowRight size={19} /></a>
        </section>
      </div>
      <footer className="wa-trip-footer">Made with care by AVELOF <span>·</span> An enquiry, not a booking</footer>
    </div>
  </main>
}
