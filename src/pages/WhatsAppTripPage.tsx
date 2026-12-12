import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Check, ChevronLeft, ChevronRight, MapPin, Sparkles, X } from 'lucide-react'
import WhatsAppIcon from '../components/WhatsAppIcon'
import { activitiesForPlaces, activityAvailabilityNote } from '../data/activities'
import { destinationOptions } from '../data/destinationOptions'
import { tripStayStyles, whatsappCabOptions, whatsappVehiclesForTravellers, type TripStayStyle } from '../data/whatsappTrip'
import { formatTripMonth, formatWhatsAppTrip, whatsAppTripHelpUrl, whatsAppTripUrl, type WhatsAppTrip } from '../services/whatsappTrip'
import { kashmirPhotoGallery } from '../data/kashmirPhotoGallery'
import './whatsappTrip.css'

const steps = ['Travel dates', 'Travellers', 'Places', 'Stays', 'Vehicle', 'Local cabs', 'Activities', 'Review']
const helpDelayMs = 60_000
const initialTrip: WhatsAppTrip = {
  startDate: '', endDate: '', dateChoice: '', adults: 2, children: 0,
  placeIds: [], stays: {}, activityIds: [], helpWithActivities: false, vehicleId: '', unionCabIds: [], notes: '',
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

function DelayedTripHelp() {
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    const timer = window.setTimeout(() => setVisible(true), helpDelayMs)
    return () => window.clearTimeout(timer)
  }, [])

  if (!visible) return null
  return <aside className="wa-trip-chat-help" aria-label="Trip planning help">
    <button type="button" className="wa-trip-help-dismiss" aria-label="Dismiss WhatsApp help" onClick={() => setVisible(false)}><X size={17} /></button>
    <p>Need help planning your trip?</p>
    <a href={whatsAppTripHelpUrl()} target="_blank" rel="noopener noreferrer"><WhatsAppIcon size={20} /> Chat with us on WhatsApp</a>
    <small>WhatsApp opens with a message for you to send.</small>
  </aside>
}

export default function WhatsAppTripPage() {
  const [trip, setTrip] = useState(initialTrip)
  const [step, setStep] = useState(0)
  const [placeIndex, setPlaceIndex] = useState(0)
  const [stayIndex, setStayIndex] = useState(0)
  const [error, setError] = useState('')
  const headingRef = useRef<HTMLHeadingElement>(null)
  const touchStart = useRef<number | null>(null)
  const place = destinationOptions[placeIndex]
  const selectedPlaces = destinationOptions.filter((option) => trip.placeIds.includes(option.id))
  const stayPlace = selectedPlaces[stayIndex]
  const availableActivities = activitiesForPlaces(trip.placeIds)
  const availableCabs = whatsappCabOptions(trip.placeIds)
  const availableVehicles = whatsappVehiclesForTravellers(trip.adults + trip.children)
  const visibleSteps = steps.filter((_, index) => index !== 5 || availableCabs.length > 0)
  const progressStep = step > 5 && !availableCabs.length ? step : step + 1

  useEffect(() => {
    document.title = 'Plan your Kashmir trip on WhatsApp | AVELOF'
  }, [])

  function moveStep(next: number) {
    setError('')
    setStep(next)
    window.scrollTo({ top: 0, behavior: 'auto' })
    requestAnimationFrame(() => headingRef.current?.focus())
  }

  function next() {
    if (step === 0) {
      if (!trip.dateChoice || (trip.dateChoice === 'exact' && (!trip.startDate || !trip.endDate || trip.startDate < todayValue() || trip.endDate < trip.startDate))) {
        setError('Please choose a month or enter valid arrival and departure dates.')
        return
      }
    }
    if (step === 1) {
      if (!Number.isInteger(trip.adults) || !Number.isInteger(trip.children) || trip.adults < 1 || trip.children < 0 || trip.adults + trip.children > 100) {
        setError('Please enter at least one adult and no more than 100 travellers in total.')
        return
      }
      if (trip.vehicleId && !whatsappVehiclesForTravellers(trip.adults + trip.children).some((car) => car.id === trip.vehicleId)) {
        setTrip((current) => ({ ...current, vehicleId: '' }))
      }
    }
    if (step === 2 && !trip.placeIds.length) {
      setError('Please add at least one place to your trip.')
      return
    }
    if (step === 3 && stayPlace) {
      if (!trip.stays[stayPlace.id]) {
        setError(`Please choose a stay option for ${stayPlace.name}.`)
        return
      }
      if (stayIndex < selectedPlaces.length - 1) {
        setError('')
        setStayIndex(stayIndex + 1)
        window.scrollTo({ top: 0, behavior: 'auto' })
        return
      }
    }
    if (step === 2) setStayIndex(0)
    moveStep(step === 4 && !availableCabs.length ? 6 : step + 1)
  }

  function back() {
    if (step === 3 && stayIndex > 0) {
      setError('')
      setStayIndex(stayIndex - 1)
      window.scrollTo({ top: 0, behavior: 'auto' })
      return
    }
    moveStep(step === 6 && !availableCabs.length ? 4 : step - 1)
  }

  function togglePlace(id: string) {
    setTrip((current) => {
      const placeIds = toggle(current.placeIds, id)
      const { [id]: removedStay, ...otherStays } = current.stays
      void removedStay
      return {
        ...current,
        placeIds,
        stays: placeIds.includes(id) ? current.stays : otherStays,
        activityIds: current.activityIds.filter((activityId) => activitiesForPlaces(placeIds).some((activity) => activity.id === activityId)),
        unionCabIds: current.unionCabIds.filter((cabId) => whatsappCabOptions(placeIds).some((cab) => cab.id === cabId)),
      }
    })
    setError('')
  }

  function changePlace(direction: number) {
    setPlaceIndex((index) => Math.min(destinationOptions.length - 1, Math.max(0, index + direction)))
  }

  function chooseStay(id: TripStayStyle) {
    setTrip((current) => ({ ...current, stays: { ...current.stays, [stayPlace.id]: id } }))
    setError('')
  }

  return <main className="wa-trip">
    <header className="wa-trip-header">
      <a href="/" className="wa-trip-brand" aria-label="AVELOF home">AVELOF<span>.</span></a>
      <span>YOUR KASHMIR STORY</span>
    </header>
    <div className="wa-trip-shell">
      <div className="wa-trip-progress">
        <div><span>YOUR TRIP, YOUR WAY</span><strong> {String(progressStep).padStart(2, '0')} / {String(visibleSteps.length).padStart(2, '0')}</strong></div>
        <div className="wa-trip-progress-track" role="progressbar" aria-label="Enquiry progress" aria-valuemin={1} aria-valuemax={visibleSteps.length} aria-valuenow={progressStep}><span style={{ width: `${progressStep / visibleSteps.length * 100}%` }} /></div>
        <small>{steps[step]}</small>
      </div>

      <section className="wa-trip-content">
        {step === 0 && <>
          <p className="wa-trip-kicker"><Sparkles size={15} /> LET'S DREAM A LITTLE</p>
          <h1 ref={headingRef} tabIndex={-1}>Select your<br /><em>travel date.</em></h1>
          <div className="wa-trip-welcome-photo"><img src={kashmirPhotoGallery.houseboat.image} alt="" /><span>YOUR KASHMIR STORY STARTS HERE</span></div>
          <p className="wa-trip-date-instruction">Select your travel month, or choose exact dates.</p>
          <div className="wa-trip-months" aria-label="Choose a travel month">
            {upcomingMonths().map((month) => <button key={month} type="button" className={`wa-trip-month ${trip.dateChoice === month ? 'selected' : ''}`} aria-pressed={trip.dateChoice === month} onClick={() => { setTrip({ ...trip, dateChoice: month }); moveStep(1) }}>{formatTripMonth(month)} <ArrowRight size={16} /></button>)}
          </div>
          <button type="button" className={`wa-trip-exact ${trip.dateChoice === 'exact' ? 'selected' : ''}`} aria-pressed={trip.dateChoice === 'exact'} onClick={() => { setTrip({ ...trip, dateChoice: 'exact' }); setError('') }}>I have exact dates <span>Choose your arrival and departure</span></button>
          {trip.dateChoice === 'exact' && <div className="wa-trip-form wa-trip-dates">
            <div className="wa-trip-fields">
              <label>Arrival date<input type="date" min={todayValue()} value={trip.startDate} onChange={(event) => setTrip({ ...trip, startDate: event.target.value })} /></label>
              <label>Departure date<input type="date" min={trip.startDate || todayValue()} value={trip.endDate} onChange={(event) => setTrip({ ...trip, endDate: event.target.value })} /></label>
            </div>
          </div>}
        </>}

        {step === 1 && <>
          <p className="wa-trip-kicker">YOUR TRAVEL COMPANIONS</p>
          <h1 ref={headingRef} tabIndex={-1}>Who's coming<br /><em>along?</em></h1>
          <p className="wa-trip-intro">Tell us how many people will be travelling, including children.</p>
          <div className="wa-trip-form">
            <div className="wa-trip-fields">
              <label>Adults<input type="number" min="1" max="100" step="1" value={trip.adults || ''} onChange={(event) => setTrip({ ...trip, adults: event.target.valueAsNumber })} /></label>
              <label>Children<input type="number" min="0" max="99" step="1" value={Number.isNaN(trip.children) ? '' : trip.children} onChange={(event) => setTrip({ ...trip, children: event.target.valueAsNumber })} /></label>
            </div>
          </div>
        </>}

        {step === 2 && <>
          <p className="wa-trip-kicker"><MapPin size={15} /> FIND YOUR PLACES</p>
          <h1 ref={headingRef} tabIndex={-1}>Where would you<br /><em>love to go?</em></h1>
          <p className="wa-trip-intro">Explore one place at a time. Add the ones you like; swipe or use the arrows to see more.</p>
          <p className="wa-trip-selection" aria-live="polite">{selectedPlaces.length ? `Your places: ${selectedPlaces.map((item) => item.name).join(', ')}` : 'No places added yet'}</p>
          <div className="wa-trip-place-actions wa-trip-browser-actions">
            <button type="button" className="wa-trip-arrow" aria-label="Previous place" disabled={placeIndex === 0} onClick={() => changePlace(-1)}><ChevronLeft /></button>
            <button type="button" className={`wa-trip-add ${trip.placeIds.includes(place.id) ? 'selected' : ''}`} aria-pressed={trip.placeIds.includes(place.id)} onClick={() => togglePlace(place.id)}>{trip.placeIds.includes(place.id) ? <><Check size={18} /> Added to my trip</> : '+ Add this place'}</button>
            <button type="button" className="wa-trip-arrow" aria-label="Next place" disabled={placeIndex === destinationOptions.length - 1} onClick={() => changePlace(1)}><ChevronRight /></button>
          </div>
          <div className="wa-trip-place" onTouchStart={(event) => { touchStart.current = event.touches[0].clientX }} onTouchEnd={(event) => {
            if (touchStart.current !== null) {
              const distance = event.changedTouches[0].clientX - touchStart.current
              if (Math.abs(distance) > 50) changePlace(distance < 0 ? 1 : -1)
              touchStart.current = null
            }
          }}>
            <img src={place.image} alt="" />
            <div className="wa-trip-place-copy">
              <span>{place.count} · {placeIndex + 1} / {destinationOptions.length}</span>
              <h2>{place.name}</h2><p>{place.detail}</p>
            </div>
          </div>
          <p className="wa-trip-caption">Images are travel inspiration, not a promise of the exact view or conditions.</p>
        </>}

        {step === 3 && stayPlace && <>
          <p className="wa-trip-kicker"><Sparkles size={15} /> STAY {stayIndex + 1} OF {selectedPlaces.length}</p>
          <h1 ref={headingRef} tabIndex={-1}>Your stay in<br /><em>{stayPlace.name}.</em></h1>
          <p className="wa-trip-intro">If you stay here, what feels right for you? We'll discuss which places need an overnight stay.</p>
          <div className="wa-trip-stays">
            {tripStayStyles.map((style) => <button key={style.id} type="button" className={`wa-trip-stay ${style.id === 'premium' ? 'featured' : ''} ${trip.stays[stayPlace.id] === style.id ? 'selected' : ''}`} aria-pressed={trip.stays[stayPlace.id] === style.id} onClick={() => chooseStay(style.id)}>
              <img src={style.image} alt="" /><span className="wa-trip-stay-body"><strong>{style.name}</strong><span>{style.description}</span>
                <span className="wa-trip-stars">{style.stars}</span>
                {style.id === 'premium' && <span className="wa-trip-badge">MOST SELLING</span>}
                <span className="wa-trip-features">{style.features.map((feature) => <span key={feature}><Check size={14} /> {feature}</span>)}</span>
              </span><span className="wa-trip-radio" aria-hidden="true">{trip.stays[stayPlace.id] === style.id && <Check size={15} />}</span>
            </button>)}
            <button type="button" className={`wa-trip-simple-choice ${trip.stays[stayPlace.id] === 'unsure' ? 'selected' : ''}`} aria-pressed={trip.stays[stayPlace.id] === 'unsure'} onClick={() => chooseStay('unsure')}>I'm not sure — help me decide</button>
          </div>
          <p className="wa-trip-caption">Photos are examples, not the hotel you'll necessarily stay in. Star ranges are preferences; hotel, classification, facilities and availability will be confirmed with you.</p>
        </>}

        {step === 4 && <>
          <p className="wa-trip-kicker">THE ROAD AHEAD</p>
          <h1 ref={headingRef} tabIndex={-1}>How would you<br /><em>like to travel?</em></h1>
          <p className="wa-trip-intro">Choose a vehicle for {trip.adults + trip.children} travellers, or let us suggest one for your group and luggage.</p>
          <div className="wa-trip-vehicles">
            <button type="button" className={`wa-trip-simple-choice ${trip.vehicleId === '' ? 'selected' : ''}`} aria-pressed={trip.vehicleId === ''} onClick={() => setTrip({ ...trip, vehicleId: '' })}>Help me choose</button>
            {availableVehicles.map((vehicle) => <button key={vehicle.id} type="button" className={`wa-trip-stay wa-trip-vehicle ${trip.vehicleId === vehicle.id ? 'selected' : ''}`} aria-pressed={trip.vehicleId === vehicle.id} onClick={() => setTrip({ ...trip, vehicleId: vehicle.id })}>
              <img src={vehicle.image} alt="" />
              <span className="wa-trip-stay-body"><strong>{vehicle.name}</strong><span>{vehicle.category}</span><span>Up to {vehicle.seats} passengers</span><span>Luggage capacity to be confirmed</span></span>
              <span className="wa-trip-radio" aria-hidden="true">{trip.vehicleId === vehicle.id && <Check size={15} />}</span>
            </button>)}
            {!availableVehicles.length && <p className="wa-trip-empty">Your group may need multiple vehicles. Choose “Help me choose” and we'll discuss options with you.</p>}
          </div>
          <p className="wa-trip-caption">Reference photos only. Vehicle, seating and luggage capacity are subject to confirmation.</p>
          <details className="wa-trip-caption"><summary>Vehicle photo credits</summary>
            <ul>{availableVehicles.filter((car) => car.photoCredit).map((car) => car.photoCredit && <li key={car.id}>{car.name}: <a href={car.photoCredit.source} target="_blank" rel="noopener noreferrer">{car.photoCredit.author}</a> · <a href={car.photoCredit.licenseUrl} target="_blank" rel="noopener noreferrer">{car.photoCredit.license}</a></li>)}</ul>
          </details>
        </>}

        {step === 5 && <>
          <p className="wa-trip-kicker">A LITTLE LOCAL KNOW-HOW</p>
          <h1 ref={headingRef} tabIndex={-1}>Local rides,<br /><em>made simple.</em></h1>
          <p className="wa-trip-intro">Some routes may need a separate local cab or a snow-chain vehicle. Would you like to ask about one?</p>
          <div className="wa-trip-options">{availableCabs.map((cab) => <label className="wa-trip-option" key={cab.id}>
            <input type="checkbox" checked={trip.unionCabIds.includes(cab.id)} onChange={() => setTrip({ ...trip, unionCabIds: toggle(trip.unionCabIds, cab.id) })} /><span><strong>{cab.label}</strong><small>{cab.description}</small></span>
          </label>)}</div>
          <p className="wa-trip-caption">Local rules, route access, availability and any extra cost must be confirmed. Selecting a cab does not book it.</p>
        </>}

        {step === 6 && <>
          <p className="wa-trip-kicker">MAKE IT MEMORABLE</p>
          <h1 ref={headingRef} tabIndex={-1}>A little more<br /><em>adventure?</em></h1>
          <p className="wa-trip-intro">Pick anything that sounds fun, or let us help you decide later.</p>
          <button type="button" className="wa-trip-simple-choice wa-trip-activity-help" onClick={() => { setTrip({ ...trip, helpWithActivities: true, activityIds: [] }); moveStep(7) }}>Help me decide activities later <ArrowRight size={17} /></button>
          {availableActivities.length ? <div className="wa-trip-options">{availableActivities.map((activity) => <label className="wa-trip-option" key={activity.id}>
            <input type="checkbox" checked={trip.activityIds.includes(activity.id)} onChange={() => setTrip({ ...trip, helpWithActivities: false, activityIds: toggle(trip.activityIds, activity.id) })} />
            <span><strong>{activity.name}</strong><small>{activity.destination} · {activity.season}</small><small>{activity.note}</small></span>
          </label>)}</div> : <p className="wa-trip-empty">No activity suggestions are listed for these places yet. Tell us what you'd like in the next step.</p>}
          <p className="wa-trip-caption">{activityAvailabilityNote}</p>
        </>}

        {step === 7 && <>
          <p className="wa-trip-kicker">ALMOST THERE</p>
          <h1 ref={headingRef} tabIndex={-1}>Your trip,<br /><em>in a nutshell.</em></h1>
          <p className="wa-trip-intro">Add any special requests, then review your message. You can go back and change your choices.</p>
          <pre className="wa-trip-summary">{formatWhatsAppTrip(trip)}</pre>
          <label className="wa-trip-notes">Anything else? <span>Optional</span><textarea rows={3} maxLength={500} placeholder="For example: a special occasion or accessibility needs" value={trip.notes} onChange={(event) => setTrip({ ...trip, notes: event.target.value })} /></label>
          <p className="wa-trip-caption">Your answers stay in this page until you open WhatsApp. You must review and tap Send there; this is not a booking confirmation. Please avoid sharing sensitive information.</p>
          <a className="wa-trip-next wa-trip-whatsapp" href={whatsAppTripUrl(trip)} target="_blank" rel="noopener noreferrer">Send your requirements on WhatsApp <ArrowRight size={19} /></a>
        </>}

        {error && <p className="wa-trip-error" role="alert">{error}</p>}
        <div className="wa-trip-navigation">
          {step > 0 && <button type="button" className="wa-trip-back" onClick={back}><ArrowLeft size={17} /> Back</button>}
          {step < 7 && (step !== 0 || trip.dateChoice === 'exact') && <button type="button" className="wa-trip-next" onClick={next}>{step === 3 && stayIndex < selectedPlaces.length - 1 ? 'Next place' : step === 6 ? 'Review my trip' : 'Continue'} <ArrowRight size={19} /></button>}
        </div>
      </section>
      <footer className="wa-trip-footer">Made with care by AVELOF <span>·</span> An enquiry, not a booking</footer>
    </div>
    <DelayedTripHelp key={`${step}:${step === 3 ? stayPlace?.id : ''}:${step === 0 && trip.dateChoice === 'exact' ? 'exact' : ''}`} />
  </main>
}
