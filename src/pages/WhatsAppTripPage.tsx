import { useEffect, useRef, useState } from 'react'
import type { MouseEvent } from 'react'
import { BedDouble, CalendarDays, CarFront, Check, CircleHelp, Crown, MapPin, Minus, MoonStar, PersonStanding, PiggyBank, PlaneLanding, PlaneTakeoff, Plus, Sparkles, UserRound, Users } from 'lucide-react'
import SiteHeader from '../components/SiteHeader'
import WhatsAppIcon from '../components/WhatsAppIcon'
import { destinationOptions } from '../data/destinationOptions'
import { roomCombinations } from '../data/roomCombinations'
import { tripDurationOptionsForPlaces, tripPlacePhotoOverrides, tripStayStyles, tripTransferCities, tripVehiclePhotoOverrides, whatsappCabOptions, whatsappVehiclesForTravellers } from '../data/whatsappTrip'
import { readSavedTripName, saveTripName } from '../services/savedTripName'
import { formatTripMonth, whatsAppTripUrl, type WhatsAppTrip } from '../services/whatsappTrip'
import './whatsappTrip.css'

const featuredPlaceIds = ['srinagar', 'gulmarg', 'pahalgam', 'sonamarg']
const featuredPlaces = featuredPlaceIds.flatMap((id) => destinationOptions.filter((place) => place.id === id))
const morePlaces = destinationOptions.filter((place) => !featuredPlaceIds.includes(place.id))
type TripFormState = WhatsAppTrip & { declinedCabIds: string[]; roomId: string }

const initialTrip: TripFormState = {
  startDate: '', endDate: '', dateChoice: '', adults: 2, children: 0,
  placeIds: ['srinagar'], stay: '', duration: '', pickupCity: 'Srinagar', dropoffCity: 'Srinagar', vehicleId: '', unionCabIds: [], declinedCabIds: [], roomId: '', preferredName: '',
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

function TripDurationLabel({ duration }: { duration: string }) {
  const [days, nights] = duration.split(' / ')
  return <span className="wa-trip-duration-values"><span><CalendarDays size={14} aria-hidden="true" />{days}</span><span><MoonStar size={14} aria-hidden="true" />{nights}</span></span>
}

export default function WhatsAppTripPage() {
  const [trip, setTrip] = useState(() => ({ ...initialTrip, preferredName: readSavedTripName() }))
  const [showMorePlaces, setShowMorePlaces] = useState(false)
  const [error, setError] = useState<'dates' | 'travellers' | 'stays' | ''>('')
  const errorRef = useRef<HTMLParagraphElement>(null)
  const selectedPlaces = destinationOptions.filter((option) => trip.placeIds.includes(option.id))
  const durationOptions = tripDurationOptionsForPlaces(trip.placeIds)
  const totalTravellers = trip.adults + trip.children
  const availableCabs = whatsappCabOptions(trip.placeIds)
  const availableVehicles = whatsappVehiclesForTravellers(totalTravellers).map((vehicle) => {
    const photo = tripVehiclePhotoOverrides[vehicle.id]
    return photo ? { ...vehicle, image: photo.image, photoCredit: photo } : vehicle
  })
  const validDates = !!trip.dateChoice && (trip.dateChoice !== 'exact' || !!trip.startDate && !!trip.endDate && trip.startDate >= todayValue() && trip.endDate >= trip.startDate)
  const validTravellers = trip.adults >= 1 && trip.children >= 0 && totalTravellers <= 100
  const validTrip = validDates && validTravellers && !!trip.stay
  const roomOptions = roomCombinations(totalTravellers)
  const selectedRoom = roomOptions.find((option) => option.id === trip.roomId) ?? roomOptions[0]
  const sendTrip = { ...trip, rooms: selectedRoom?.label, preferredName: trip.preferredName?.trim() }

  useEffect(() => {
    document.title = 'Plan your Kashmir trip on WhatsApp | AVELOF'
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' })
  }, [])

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
      const unionCabIds = whatsappCabOptions(placeIds).map((cab) => cab.id).filter((cabId) => !current.declinedCabIds.includes(cabId))
      const durations = tripDurationOptionsForPlaces(placeIds)
      const duration = durations.length === 1 ? durations[0] : durations.includes(current.duration) ? current.duration : durations[1] ?? ''
      return { ...current, placeIds, unionCabIds, duration }
    })
  }

  function toggleCab(id: string) {
    setTrip((current) => ({
      ...current,
      unionCabIds: toggle(current.unionCabIds, id),
      declinedCabIds: toggle(current.declinedCabIds, id),
    }))
  }

  function changeTravellerCount(field: 'adults' | 'children', change: number) {
    setTrip((current) => {
      const count = current[field] + change
      const total = current.adults + current.children + change
      if (count < (field === 'adults' ? 1 : 0) || total > 100) return current
      const vehicleId = current.vehicleId === 'help' || whatsappVehiclesForTravellers(total).some((car) => car.id === current.vehicleId) ? current.vehicleId : ''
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
          <h1 id="trip-dates"><CalendarDays size={23} aria-hidden="true" /> Dates</h1>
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
          <h2 id="trip-travellers"><Users size={21} aria-hidden="true" /> People</h2>
          {error === 'travellers' && <p ref={errorRef} tabIndex={-1} className="wa-trip-error" role="alert">Please include at least one adult and no more than 100 travellers.</p>}
          <div className="wa-trip-form wa-trip-traveller-form"><div className="wa-trip-travellers">
            {([
              { field: 'adults', label: 'Adults', age: '15 years and above', min: 1, icon: UserRound },
              { field: 'children', label: 'Children', age: '5 to 14 years', min: 0, icon: PersonStanding },
            ] as const).map(({ field, label, age, min, icon: Icon }) => <div className="wa-trip-traveller-row" key={field}>
              <div className="wa-trip-traveller-info"><span className="wa-trip-traveller-icon" aria-hidden="true"><Icon size={20} /></span><div className="wa-trip-traveller-label"><strong>{label}</strong><span>{age}</span></div></div>
              <div className="wa-trip-counter" role="group" aria-label={`${label} count`}>
                <button type="button" aria-label={`Remove ${label}`} disabled={trip[field] <= min} onClick={() => changeTravellerCount(field, -1)}><Minus size={18} aria-hidden="true" /></button>
                <output aria-label={`${label} total`} aria-live="polite">{trip[field]}</output>
                <button type="button" aria-label={`Add ${label}`} disabled={totalTravellers >= 100} onClick={() => changeTravellerCount(field, 1)}><Plus size={18} aria-hidden="true" /></button>
              </div>
            </div>)}
          </div><p className="wa-trip-child-note">Children below 5 years are complimentary.</p>
          <div className="wa-trip-transfer-fields">
            <div className="wa-trip-city-row" role="group" aria-label="Pick-up city"><span className="wa-trip-city-label"><PlaneTakeoff size={14} aria-hidden="true" />Pick-up</span><div className="wa-trip-city-options">{tripTransferCities.map((city) => <button key={city} type="button" aria-pressed={trip.pickupCity === city} className={trip.pickupCity === city ? 'selected' : ''} onClick={() => setTrip((current) => ({ ...current, pickupCity: city }))}><MapPin size={13} aria-hidden="true" />{city}</button>)}</div></div>
            <div className="wa-trip-city-row" role="group" aria-label="Drop-off city"><span className="wa-trip-city-label"><PlaneLanding size={14} aria-hidden="true" />Drop-off</span><div className="wa-trip-city-options">{tripTransferCities.map((city) => <button key={city} type="button" aria-pressed={trip.dropoffCity === city} className={trip.dropoffCity === city ? 'selected' : ''} onClick={() => setTrip((current) => ({ ...current, dropoffCity: city }))}><MapPin size={13} aria-hidden="true" />{city}</button>)}</div></div>
          </div>
        </div>
        </section>

        {roomOptions.length > 0 && <section className="wa-trip-section" aria-labelledby="trip-rooms">
          <h2 id="trip-rooms"><BedDouble size={21} aria-hidden="true" /> Rooms</h2>
          <p className="wa-trip-selection">Rooms for {totalTravellers} {totalTravellers === 1 ? 'person' : 'people'}. Every room is filled exactly; single-person rooms are not offered.</p>
          <div className="wa-trip-room-options" role="group" aria-label="Room options">{roomOptions.map((option) => {
            const selected = selectedRoom?.id === option.id
            return <button key={option.id} type="button" className={`wa-trip-room-card ${selected ? 'selected' : ''}`} aria-pressed={selected} onClick={() => setTrip((current) => ({ ...current, roomId: option.id }))}>
              <span className="wa-trip-room-icon" aria-hidden="true"><BedDouble size={22} /></span>
              <span className="wa-trip-room-body"><strong>{option.label}</strong><span>{option.roomCount} {option.roomCount === 1 ? 'room' : 'rooms'} for {totalTravellers} guests</span></span>
              {selected && <Check className="wa-trip-room-check" size={20} aria-hidden="true" />}
            </button>
          })}</div>
        </section>}

        <section className="wa-trip-section" aria-labelledby="trip-places">
          <h2 id="trip-places"><MapPin size={20} /> Places</h2>
          <p className="wa-trip-selection" aria-live="polite">{selectedPlaces.length ? `Your places: ${selectedPlaces.map((item) => item.name).join(', ')}` : 'No places added yet'}</p>
          <div className="wa-trip-places" aria-label="Choose places">
            {[...featuredPlaces, ...(showMorePlaces ? morePlaces : [])].map((place) => {
              const selected = trip.placeIds.includes(place.id)
              return <button key={place.id} type="button" className={`wa-trip-place-card ${selected ? 'selected' : ''}`} aria-pressed={selected} onClick={() => togglePlace(place.id)}>
                <img src={tripPlacePhotoOverrides[place.id] ?? place.image} alt="" loading="lazy" decoding="async" /><span className="wa-trip-place-card-name">{place.name}</span>
                <span className="wa-trip-place-card-status">{selected ? <><Check size={19} aria-hidden="true" /> Added</> : <><Plus size={19} aria-hidden="true" /> Add</>}</span>
              </button>
            })}
          </div>
          {morePlaces.length > 0 && <button type="button" className="wa-trip-more-places" aria-expanded={showMorePlaces} onClick={() => setShowMorePlaces((shown) => !shown)}>{showMorePlaces ? 'Show fewer places' : 'More places'}</button>}
          {showMorePlaces && <p className="wa-trip-caption">Manasbal Lake photo: <a href="https://commons.wikimedia.org/wiki/File:Manasbal_Lake_1.jpg" target="_blank" rel="noopener noreferrer">BiyingTram</a> · <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC BY 4.0</a> · resized and displayed cropped.</p>}
        </section>

        <section className="wa-trip-section" aria-labelledby="trip-stays">
          <h2 id="trip-stays"><BedDouble size={21} aria-hidden="true" /> Stay</h2>
          {error === 'stays' && <p ref={errorRef} tabIndex={-1} className="wa-trip-error" role="alert">Please choose a stay option for your trip.</p>}
          <div className="wa-trip-stays">
            {tripStayStyles.map((style) => {
              const StayIcon = style.id === 'budget' ? PiggyBank : style.id === 'premium' ? Sparkles : Crown
              return <button key={style.id} type="button" className={`wa-trip-stay wa-trip-style-${style.id} ${style.id === 'premium' ? 'featured' : ''} ${trip.stay === style.id ? 'selected' : ''}`} aria-pressed={trip.stay === style.id} onClick={() => {
              setTrip({ ...trip, stay: style.id })
              setError('')
              if (durationOptions.length) requestAnimationFrame(() => goToSection('trip-length'))
              else goToSection('trip-vehicles')
            }}>
              <img src={style.image} alt="" loading="lazy" decoding="async" /><span className="wa-trip-stay-body"><span className="wa-trip-stay-title"><StayIcon className="wa-trip-style-icon" size={18} aria-hidden="true" /><strong>{style.name}</strong></span><span>{style.description}</span>
                <span className="wa-trip-stars">{style.stars}</span>{style.id === 'premium' && <span className="wa-trip-badge">MOST SELLING</span>}
                <span className="wa-trip-features">{style.features.map((feature) => <span key={feature}><Check size={14} aria-hidden="true" /><span>{feature}</span></span>)}</span>
              </span><span className="wa-trip-radio" aria-hidden="true">{trip.stay === style.id && <Check size={15} />}</span>
            </button>
            })}
          </div>
          {trip.stay && durationOptions.length > 0 && <div id="trip-length" className="wa-trip-duration-block">
            <h3>Duration</h3>
            <div className="wa-trip-duration" role="group" aria-label="Suggested trip length">
              {durationOptions.length === 1
                ? <div className="wa-trip-stay wa-trip-duration-choice selected" role="status"><span className="wa-trip-stay-body"><strong>Recommended</strong><TripDurationLabel duration={durationOptions[0]} /></span><span className="wa-trip-radio" aria-hidden="true"><Check size={15} /></span></div>
                : durationOptions.map((duration, index) => <button key={duration} type="button" className={`wa-trip-stay wa-trip-duration-choice ${trip.duration === duration ? 'selected' : ''}`} aria-pressed={trip.duration === duration} onClick={() => setTrip((current) => ({ ...current, duration: current.duration === duration ? '' : duration }))}><span className="wa-trip-stay-body"><TripDurationLabel duration={duration} /><span>{index === 1 ? 'Preferred' : 'Alternative'}</span></span><span className="wa-trip-radio" aria-hidden="true">{trip.duration === duration && <Check size={15} />}</span></button>)}
            </div>
          </div>}
        </section>

        <section className="wa-trip-section" aria-labelledby="trip-vehicles">
          <h2 id="trip-vehicles"><CarFront size={21} aria-hidden="true" /> Travel</h2>
          <div className="wa-trip-vehicles">
            <button type="button" className={`wa-trip-simple-choice ${trip.vehicleId === 'help' ? 'selected' : ''}`} aria-pressed={trip.vehicleId === 'help'} onClick={() => { setTrip({ ...trip, vehicleId: 'help' }); goToSection(availableCabs.length ? 'trip-cabs' : 'trip-send') }}><CircleHelp size={18} aria-hidden="true" /> Help me choose</button>
            {availableVehicles.map((vehicle) => <button key={vehicle.id} type="button" className={`wa-trip-stay wa-trip-vehicle ${trip.vehicleId === vehicle.id ? 'selected' : ''}`} aria-pressed={trip.vehicleId === vehicle.id} onClick={() => { setTrip({ ...trip, vehicleId: vehicle.id }); goToSection(availableCabs.length ? 'trip-cabs' : 'trip-send') }}>
              <img src={vehicle.image} alt="" loading="lazy" decoding="async" /><span className="wa-trip-stay-body"><strong>{vehicle.name}</strong><span>{vehicle.category}</span><span>Up to {vehicle.seats} passengers</span></span>
              <span className="wa-trip-radio" aria-hidden="true">{trip.vehicleId === vehicle.id && <Check size={15} />}</span>
            </button>)}
            {!availableVehicles.length && <p className="wa-trip-empty">Your group may need multiple vehicles. Choose “Help me choose” and we'll discuss options with you.</p>}
          </div>
        </section>

        {availableCabs.length > 0 && <section className="wa-trip-section" aria-labelledby="trip-cabs">
          <h2 id="trip-cabs">Rides</h2>
          <div className="wa-trip-options">{availableCabs.map((cab) => <label className="wa-trip-option" key={cab.id}>
            <input type="checkbox" checked={trip.unionCabIds.includes(cab.id)} onChange={() => toggleCab(cab.id)} /><span><strong>{cab.label}</strong><small>{cab.description}</small></span>
          </label>)}</div>
          <p className="wa-trip-caption">Local rules, route access, availability and any extra cost must be confirmed. Selecting a cab does not book it.</p>
        </section>}

        <section className="wa-trip-section" aria-labelledby="trip-name">
          <h2 id="trip-name"><UserRound size={21} aria-hidden="true" /> Your name</h2>
          <div className="wa-trip-form"><div className="wa-trip-fields">
            <label>Your good name, please? (optional)<input className="wa-trip-name-input" type="text" autoComplete="name" maxLength={100} value={trip.preferredName} onChange={(event) => { saveTripName(event.target.value); setTrip((current) => ({ ...current, preferredName: event.target.value })) }} placeholder="Enter your name" /></label>
          </div></div>
        </section>

        <div id="trip-send">
          <a className="wa-trip-next wa-trip-whatsapp" href={validTrip ? whatsAppTripUrl(sendTrip) : '#trip-send'} target={validTrip ? '_blank' : undefined} rel="noopener noreferrer" onClick={validateSend}><WhatsAppIcon size={19} /> Send your requirements on WhatsApp</a>
        </div>
      </div>
      <footer className="wa-trip-footer">
        Made with care by AVELOF <span>·</span> An enquiry, not a booking
        {availableVehicles.some((car) => car.photoCredit) && <details className="wa-trip-caption"><summary>Image credits</summary><ul>{availableVehicles.filter((car) => car.photoCredit).map((car) => car.photoCredit && <li key={car.id}>{car.name}: <a href={car.photoCredit.source} target="_blank" rel="noopener noreferrer">{car.photoCredit.author}</a> · <a href={car.photoCredit.licenseUrl} target="_blank" rel="noopener noreferrer">{car.photoCredit.license}</a></li>)}</ul></details>}
      </footer>
    </div>
  </main>
}
