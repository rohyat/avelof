import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowDown, ArrowUp, Download, Plus, RefreshCw, Save, Search, Share2, Trash2 } from 'lucide-react'
import { z } from 'zod'
import { rentalCars } from '../data/catalog'
import { getGuestDistribution, gondolaPhasePrices, itineraryBuilderDestinations, itineraryPackageItems, shikaraDurationLabel, synchronizeActivityGuests } from '../data/itineraryBuilder'
import { itineraryTierNames, stayHotelTier } from '../data/itineraryBuilder'
import { itineraryTerms } from '../data/itineraryTerms'
import { hotelCategories, hotelCategoryLabel, houseboatCategories, legacyHotelCategories } from '../data/hotelRegistration'
import { changeArrivalPlan, changeItineraryMeals, createItineraryDraft, dayStart, destinationImages, groupedStayHotels, itineraryMealChoice, itineraryPackageDetails, itineraryPdfFilename, itineraryStays, overnightOptions, resizeItinerary, selectedStayHotels, stayDisplayName, suggestedOvernightForDestination, synchronizeItinerary, updateDayPlan, getPackagePricing, getActivitiesSummary } from '../data/itineraryBuilder'
import { formatItineraryRouteLeg, itineraryRouteLegs } from '../data/itineraryRoutes'
import { itineraryDraftSchema, itineraryRoomTypes } from '../services/itineraryBuilderSchema'
import { itineraryProblems } from '../services/itineraryValidation'
import type { BuilderDay, ItineraryDraft, ItineraryRoomType } from '../services/itineraryBuilderSchema'
import { HotelError, hotelErrorText, loadPublicHotels, requestHotel, toCatalogHotel } from '../services/hotelService'
import type { Hotel } from '../types'
import ItineraryTemplates from '../components/ItineraryTemplates'
import MonthPicker from '../components/MonthPicker'
import AdminSectionNav from '../components/AdminSectionNav'
import { canSharePdf, pdfFile, sharePdf } from '../services/pdfSharing'
import { guestFieldsSchema } from '../services/guestSchema'
import { createGuest } from '../services/guestService'
import './itineraryBuilder.css'

const textLines = (value: string) => value.split('\n').map(line => line.trim()).filter(Boolean)
const vehicleItemIds = ['chain-vehicle', 'sonamarg-chain', 'pahalgam-union']
const categoryOrder: readonly string[] = [...hotelCategories, ...legacyHotelCategories, ...houseboatCategories]
const categoryRank = (category: string) => { const index = categoryOrder.indexOf(category); return index < 0 ? categoryOrder.length : index }

// Package-matching categories first, then every other category from lowest to highest; names A–Z inside each.
function stayCategoryGroups(groups: { matching: Hotel[]; above: Hotel[]; below: Hotel[] }, search: string) {
  const matchingIds = new Set(groups.matching.map(hotel => hotel.id))
  const byCategory = new Map<string, Hotel[]>()
  for (const hotel of [...groups.matching, ...groups.below, ...groups.above]) {
    if (search && !hotel.name.toLowerCase().includes(search)) continue
    byCategory.set(hotel.category, [...(byCategory.get(hotel.category) ?? []), hotel])
  }
  return [...byCategory].map(([category, list]) => ({
    category, matching: list.some(hotel => matchingIds.has(hotel.id)),
    hotels: list.sort((first, second) => first.name.localeCompare(second.name)),
  })).sort((first, second) => Number(second.matching) - Number(first.matching) || categoryRank(first.category) - categoryRank(second.category))
}

export default function ItineraryBuilderPage() {
  const [draft, setDraft] = useState<ItineraryDraft>(() => synchronizeActivityGuests(createItineraryDraft()))
  const [quantityInputs, setQuantityInputs] = useState<Record<string, string>>({})
  const [priceInputs, setPriceInputs] = useState<Record<string, string>>({})
  const [dayCountInput, setDayCountInput] = useState(() => String(draft.days.length))
  const [numberInputs, setNumberInputs] = useState(() => ({ travellers: String(draft.travellers), roomsPerNight: '', pricePerPerson: String(draft.pricePerPerson), advancePercent: String(draft.advancePercent) }))
  const [initialFingerprint, setInitialFingerprint] = useState(() => JSON.stringify(draft))
  const [downloadedFingerprint, setDownloadedFingerprint] = useState('')
  const [hotels, setHotels] = useState<Hotel[]>([])
  const [authorized, setAuthorized] = useState<boolean | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  const [preview, setPreview] = useState<{ url: string; file: File; fingerprint: string; hotels: Hotel[] } | null>(null)
  const [sharing, setSharing] = useState(false)
  const [shareError, setShareError] = useState('')
  const [previewError, setPreviewError] = useState('')
  const [rendering, setRendering] = useState(false)
  const [guestPhone, setGuestPhone] = useState('')
  const [guestSaving, setGuestSaving] = useState(false)
  const [guestSaved, setGuestSaved] = useState(false)
  const [guestError, setGuestError] = useState('')
  const [hotelSearch, setHotelSearch] = useState<Record<string, string>>({})
  const guestPending = useRef({ fingerprint: '', id: crypto.randomUUID() })
  const guestInFlight = useRef(false)
  const fingerprint = JSON.stringify(draft)
  const dirty = initialFingerprint !== fingerprint && downloadedFingerprint !== fingerprint
  const validation = itineraryDraftSchema.safeParse(draft)
  const packageDetails = itineraryPackageDetails(draft)
  const firstVehicleIndex = draft.packageItems.findIndex(item => vehicleItemIds.includes(item.id))
  const checklistItems = draft.packageItems.filter(item => !vehicleItemIds.includes(item.id))
  if (firstVehicleIndex >= 0) checklistItems.splice(firstVehicleIndex, 0, ...vehicleItemIds.flatMap(id => draft.packageItems.filter(item => item.id === id)))
  const problems = itineraryProblems(validation.success ? [] : validation.error.issues, {
    dayCount: dayCountInput, dayCountValue: draft.days.length, travellers: numberInputs.travellers, advancePercent: numberInputs.advancePercent,
  })
  const validationError = problems.length > 0

  useEffect(() => {
    const controller = new AbortController()
    requestHotel('/api/itineraries', 'GET', undefined, controller.signal).then(async response => {
      if (controller.signal.aborted) return
      z.object({ authorized: z.literal(true), storage: z.literal(false) }).parse(response)
      setAuthorized(true)
      const [kashmirHotels, jammuHotels] = await Promise.all([
        loadPublicHotels(controller.signal), loadPublicHotels(controller.signal, undefined, 'Jammu'),
      ])
      if (controller.signal.aborted) return
      setHotels([...kashmirHotels, ...jammuHotels].map(toCatalogHotel)); setLoaded(true)
    }).catch((failure: unknown) => {
      if (controller.signal.aborted) return
      if (failure instanceof HotelError && failure.status === 401) setAuthorized(false)
      else { console.error('Itinerary builder loading failed', failure); setError(hotelErrorText(failure)) }
    })
    return () => controller.abort()
  }, [revision])

  useEffect(() => {
    if (!authorized || !loaded || validationError) return
    const controller = new AbortController()
    let url = ''
    const timer = window.setTimeout(async () => {
      setRendering(true); setPreviewError('')
      try {
        const { buildEditableItineraryPdf } = await import('../services/builderItineraryPdf')
        const pdf = await buildEditableItineraryPdf(draft, hotels, controller.signal)
        if (controller.signal.aborted) return
        const file = pdfFile(pdf.output('blob'), itineraryPdfFilename(draft.guestName))
        url = URL.createObjectURL(file)
        setPreview({ url, file, fingerprint, hotels })
      } catch (failure) {
        if (!controller.signal.aborted) {
          console.error('Itinerary preview failed', failure)
          setPreviewError(failure instanceof Error ? failure.message : 'Could not build the itinerary preview. Please retry.')
        }
      } finally { if (!controller.signal.aborted) setRendering(false) }
    }, 750)
    return () => { window.clearTimeout(timer); controller.abort(); if (url) URL.revokeObjectURL(url) }
  }, [draft, fingerprint, hotels, authorized, loaded, validationError, revision])

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => { if (dirty) event.preventDefault() }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  function edit(next: ItineraryDraft) {
    if (next.days.length !== draft.days.length) setDayCountInput(String(next.days.length))
    setDraft(synchronizeActivityGuests(next))
  }
  function changeQuantity(id: string, value: string) {
    setQuantityInputs(current => ({ ...current, [id]: value }))
    if (value.trim()) edit({ ...draft, packageItems: draft.packageItems.map(item => item.id === id ? { ...item, quantity: Number(value) } : item) })
  }
  function normalizeQuantity(id: string) {
    if (quantityInputs[id] !== '') return
    setQuantityInputs(current => ({ ...current, [id]: '1' }))
    edit({ ...draft, packageItems: draft.packageItems.map(item => item.id === id ? { ...item, quantity: 1 } : item) })
  }
  function changeUnitPrice(id: string, value: string) {
    setPriceInputs(current => ({ ...current, [id]: value }))
    const price = Number(value)
    if (value.trim() && Number.isInteger(price) && price >= 0 && price <= 1000000) {
      edit({ ...draft, packageItems: draft.packageItems.map(item => item.id === id ? { ...item, customPricePerUnit: price } : item) })
    }
  }
  function resetUnitPrice(id: string) {
    setPriceInputs(current => { const next = { ...current }; delete next[id]; return next })
    edit({ ...draft, packageItems: draft.packageItems.map(item => item.id === id ? { ...item, customPricePerUnit: undefined } : item) })
  }
  function changeDay(index: number, patch: Partial<BuilderDay>) {
    edit(updateDayPlan(draft, index, patch))
  }
  function changeNumber(key: keyof typeof numberInputs, value: string) {
    setNumberInputs(current => ({ ...current, [key]: value }))
    if (key === 'roomsPerNight') {
      const count = value.trim() ? Number(value) : null
      const valid = count !== null && Number.isInteger(count) && count >= 1 && count <= 100
      const roomExtraBeds = count === null ? [] : valid
        ? Array.from({ length: count }, (_, index) => draft.roomExtraBeds[index] ?? false)
        : draft.roomExtraBeds
      const roomTypes = count === null ? [] : valid
        ? Array.from({ length: count }, (_, index) => draft.roomTypes[index] ?? 'Double')
        : draft.roomTypes
      edit({ ...draft, roomsPerNight: count, roomTypes, roomExtraBeds })
    } else if (value.trim()) edit({ ...draft, [key]: Number(value) })
  }
  function normalizeNumber(key: keyof typeof numberInputs) {
    const value = numberInputs[key]
    if (value.trim() && Number.isFinite(Number(value))) setNumberInputs(current => ({ ...current, [key]: String(Number(value)) }))
  }
  function moveDay(index: number, offset: number) {
    const days = [...draft.days]
    ;[days[index], days[index + offset]] = [days[index + offset], days[index]]
    edit(synchronizeItinerary({ ...draft, days }, draft))
  }
  function startFresh() {
    if (dirty && !window.confirm('Start fresh? Download your current PDF or save a template first if you need it. Unsaved changes will be lost.')) return
    openDraft(createItineraryDraft(draft.tier))
  }
  function openDraft(next: ItineraryDraft) {
    if (!next.packageItems.some(item => item.id === 'sonamarg-chain') && next.packageItems.length < 40) {
      const item = itineraryPackageItems.find(value => value.id === 'sonamarg-chain')!
      next = { ...next, packageItems: [...next.packageItems, { ...item }] }
    }
    next = synchronizeActivityGuests(next)
    setQuantityInputs({})
    setPriceInputs({})
    setHotelSearch({})
    setGuestPhone(''); setGuestSaved(false); setGuestError('')
    guestPending.current = { fingerprint: '', id: crypto.randomUUID() }
    setDraft(next); setDayCountInput(String(next.days.length)); setDownloadedFingerprint('')
    setNumberInputs({ travellers: String(next.travellers), roomsPerNight: next.roomsPerNight === null ? '' : String(next.roomsPerNight), pricePerPerson: String(next.pricePerPerson), advancePercent: String(next.advancePercent) })
    setInitialFingerprint(JSON.stringify(next))
  }
  const previewCurrent = preview?.fingerprint === fingerprint && preview.hotels === hotels && loaded && !rendering && !previewError && !validationError
  async function shareItinerary() {
    if (!previewCurrent || !preview || sharing) return
    setSharing(true); setShareError('')
    try { if (await sharePdf(preview.file)) setDownloadedFingerprint(preview.fingerprint) }
    catch (failure) {
      console.error('Itinerary sharing failed', failure)
      setShareError(failure instanceof Error ? failure.message : 'Could not share the itinerary PDF. Try Download instead.')
    } finally { setSharing(false) }
  }
  async function saveGuest() {
    if (guestInFlight.current || guestSaved) return
    setGuestError('')
    if (!numberInputs.travellers.trim() || Number(dayCountInput) !== draft.days.length) { setGuestError('Check the number of guests and days before saving.'); return }
    if (draft.pricePerAdult === undefined && draft.pricePerPerson === 0) { setGuestError('Enter the price per adult before saving the guest.'); return }
    const parsed = guestFieldsSchema.safeParse({ name: draft.guestName, phone: guestPhone, startDate: draft.travelDate, endDate: '', days: draft.days.length, people: draft.travellers, pricePerPerson: getPackagePricing(draft).adult, ticketsBooked: draft.ticketsBooked, comment: 'Shared the package' })
    if (!parsed.success) { setGuestError(parsed.error.issues.map(issue => issue.message).join(' ')); return }
    const currentFingerprint = JSON.stringify(parsed.data)
    if (guestPending.current.fingerprint && guestPending.current.fingerprint !== currentFingerprint) guestPending.current.id = crypto.randomUUID()
    guestPending.current.fingerprint = currentFingerprint
    guestInFlight.current = true; setGuestSaving(true)
    try { await createGuest(guestPending.current.id, parsed.data); setGuestSaved(true) }
    catch (failure) { setGuestError(failure instanceof HotelError ? failure.message : 'Guest could not be saved. Please try again.') }
    finally { guestInFlight.current = false; setGuestSaving(false) }
  }

  return <section className="page-width itinerary-builder itinerary-workspace">
    <p className="eyebrow">AVELOF owner access</p><h1>Itinerary builder</h1>
    <AdminSectionNav current="Itineraries" />
    {error && <p className="enquiry-error" role="alert">{error}</p>}
    {authorized === null && !error && <p role="status">Checking owner access...</p>}
    {authorized === false && <p>Sign in through <Link to="/admin/panel">Owner sign-in</Link>, then return to the itinerary builder. Itineraries are created only in your browser.</p>}
    {(!loaded || error) && <button className="button button-outline" onClick={() => { setError(''); setRevision(value => value + 1) }}><RefreshCw size={16} /> Retry loading</button>}
    {authorized && <>
      <p>Build a fresh journey or open a local template, update the guest details and download the AVELOF PDF. Templates stay in this browser; guest details are saved only when you choose Save shared package. Create receipts in <Link to="/admin/panel/payments">Payments</Link>.</p>
      {validationError && <div className="itinerary-validation" role="status">
        <strong>Complete these details to generate the PDF:</strong>
        <ul>{problems.map(problem => <li key={`${problem.section}-${problem.message}`}><a href={`#${problem.section}`}>{problem.message}</a></li>)}</ul>
      </div>}
      <div className="itinerary-builder-toolbar">
        <button className="button button-outline" disabled={guestSaving} onClick={startFresh}><Plus size={16} /> Start fresh</button>
        <div className="itinerary-workspace-summary"><span>{draft.days.length} days / {draft.days.length - 1} nights</span><span>{draft.travellers} guests</span><span>{draft.tier}</span></div>
      </div>
      <nav className="itinerary-editor-shortcuts" aria-label="Itinerary editor sections"><a href="#itinerary-guest">Guest</a><a href="#itinerary-overview">Trip overview</a><a href="#itinerary-days">Day-by-day journey</a><a href="#itinerary-preview">PDF preview</a></nav>
      <div className="itinerary-builder-layout">
        <fieldset className="itinerary-builder-editor" disabled={guestSaving}>
          <legend className="sr-only">Edit itinerary</legend>
          <section className="itinerary-editor-section" id="itinerary-guest">
            <h2>Guest details</h2>
            <div className="itinerary-guest-fields">
              <label>Guest name<input autoComplete="off" maxLength={60} value={draft.guestName} onChange={event => edit({ ...draft, guestName: event.target.value })} placeholder="e.g. Rahul Sharma" /></label>
              <label>Phone number (private)<input type="tel" autoComplete="off" maxLength={30} value={guestPhone} onChange={event => setGuestPhone(event.target.value)} placeholder="98765 43210" aria-describedby="itinerary-guest-phone-help" /></label>
            </div>
            <p id="itinerary-guest-phone-help" className="itinerary-field-hint">10 digits, with or without +91. The phone number never appears on the PDF or in templates. Saving stores the base price per adult.</p>
            {guestError && <p className="enquiry-error" role="alert">{guestError}</p>}
            {guestSaved ? <p role="status">Guest saved. Edit the record in <Link to="/admin/panel/guests">Guest management</Link>, or start fresh for another guest.</p> : <button type="button" className="button button-dark itinerary-guest-save" disabled={guestSaving} onClick={() => void saveGuest()}><Save size={16} /> {guestSaving ? 'Saving guest...' : 'Save shared package'}</button>}
          </section>
          <ItineraryTemplates draft={draft} inputError={Number(dayCountInput) !== draft.days.length ? 'Enter a whole number of days between 2 and 15.' : [numberInputs.travellers, numberInputs.pricePerPerson, numberInputs.advancePercent].some(value => !value.trim()) ? 'Enter the number of guests, price per person and advance payment before saving a template.' : ''} onOpen={next => {
            if (dirty && !window.confirm('Open this template? Unsaved itinerary changes will be lost.')) return
            openDraft(next)
          }} />
          <section className="itinerary-editor-section" id="itinerary-overview">
            <h2>Trip overview</h2>
            <div className="itinerary-fields">
              <label>Package tier<select value={draft.tier} onChange={event => {
                const tier = event.target.value as ItineraryDraft['tier']
                edit({ ...draft, tier })
              }}><option value="deluxe">Comfort</option><option value="classic">Classic</option><option value="premium">Premium</option><option value="luxury">Luxury</option></select></label>
              <label>Package title<input maxLength={80} value={draft.title} onChange={event => edit({ ...draft, title: event.target.value })} /></label>
              <label>Number of days<input type="number" min={2} max={15} value={dayCountInput} onBlur={() => { if (dayCountInput.trim() && Number.isFinite(Number(dayCountInput))) setDayCountInput(String(Number(dayCountInput))) }} onChange={event => { setDayCountInput(event.target.value); const count = Number(event.target.value); if (Number.isInteger(count) && count >= 2 && count <= 15) edit(resizeItinerary(draft, count)) }} /></label>
              <MonthPicker label="Trip month (optional)" value={draft.travelDate} onChange={date => edit({ ...draft, travelDate: date })} />
              <label>Number of guests<input type="number" min={1} max={100} value={numberInputs.travellers} onBlur={() => normalizeNumber('travellers')} onChange={event => changeNumber('travellers', event.target.value)} /></label>
              <div className="itinerary-guest-distribution">
                <label>Number of adults<input type="number" min={0} max={100} value={draft.numAdults ?? ''} onChange={event => edit({ ...draft, numAdults: event.target.value ? Number(event.target.value) : undefined })} placeholder="All guests" /></label>
                <label>Number of children (7-15 years)<input type="number" min={0} max={100} value={draft.numChildren ?? ''} onChange={event => edit({ ...draft, numChildren: event.target.value ? Number(event.target.value) : undefined })} placeholder="0" /></label>
              </div>
              <label>Price per adult (INR)<input type="number" min={0} max={10000000} step="0.01" value={draft.pricePerAdult ?? ''} onChange={event => edit({ ...draft, pricePerAdult: event.target.value ? Number(event.target.value) : undefined })} placeholder="Enter price for adults" /></label>
              {(draft.numChildren ?? 0) > 0 && <label>Price per child 7-15 (INR)<input type="number" min={0} max={10000000} step="0.01" value={draft.pricePerChild ?? ''} onChange={event => edit({ ...draft, pricePerChild: event.target.value ? Number(event.target.value) : undefined })} placeholder="Leave empty for 50% of adult price" /></label>}
              <label>Rooms per night<input type="number" min={1} max={100} step={1} value={numberInputs.roomsPerNight} onBlur={() => normalizeNumber('roomsPerNight')} onChange={event => changeNumber('roomsPerNight', event.target.value)} /></label>
              <p>One room count applies to every overnight stay. Required when accommodation is included.</p>
              <label>Tickets booked<select value={draft.ticketsBooked} onChange={event => edit({ ...draft, ticketsBooked: event.target.value === 'yes' ? 'yes' : 'not-sure' })}><option value="yes">Yes</option><option value="not-sure">Not sure</option></select></label>
              <label>Advance payment (%)<input type="number" min={0} max={100} value={numberInputs.advancePercent} onBlur={() => normalizeNumber('advancePercent')} onChange={event => changeNumber('advancePercent', event.target.value)} /></label>
              <label>Transport<select value={draft.transport} onChange={event => edit({ ...draft, transport: event.target.value })}>{rentalCars.map(vehicle => <option key={vehicle.id} value={vehicle.name}>{vehicle.category === 'Sedan' ? `Sedan (${vehicle.name})` : vehicle.name}</option>)}</select></label>
              <label>Meal plan<select aria-label="Meal plan" value={itineraryMealChoice(draft)} onChange={event => edit(changeItineraryMeals(draft, event.target.value))}><option value="both">Breakfast &amp; dinner</option><option value="breakfast">Breakfast only</option><option value="dinner">Dinner only</option><option value="none">Meals not included</option></select></label>
              <p>Meal summary: {packageDetails.mealPlan}. Breakfast, dinner and optional lunch stay synchronized with the checklist below.</p>
              <label>Price wording<textarea value={draft.priceNote} maxLength={120} onChange={event => edit({ ...draft, priceNote: event.target.value })} /></label>
            </div>
            {draft.roomTypes.length > 0 && <fieldset className="itinerary-room-options">
              <legend>Room type for each room</legend>
              <p>Choose Double, Triple or Family for each room. Double rooms can add one extra bed. This arrangement applies to every overnight stay.</p>
              <div className="itinerary-room-list">{draft.roomTypes.map((roomType, index) => <div className="itinerary-room-choice" key={index}>
                <label>Room {index + 1} type<select aria-label={`Room ${index + 1} type`} value={roomType} onChange={event => {
                  const nextType = event.target.value as ItineraryRoomType
                  edit({ ...draft, roomTypes: draft.roomTypes.map((value, room) => room === index ? nextType : value), roomExtraBeds: draft.roomExtraBeds.map((value, room) => room === index ? nextType === 'Double' && value : value) })
                }}>{itineraryRoomTypes.map(type => <option key={type} value={type}>{type} room</option>)}</select></label>
                {roomType === 'Double' && <label className="itinerary-room-extra"><input type="checkbox" checked={draft.roomExtraBeds[index] ?? false} onChange={event => edit({ ...draft, roomExtraBeds: draft.roomExtraBeds.map((value, room) => room === index ? event.target.checked : value) })} />
                  Room {index + 1}: extra bed</label>}
              </div>)}</div>
            </fieldset>}
            <strong>{draft.days.length} days / {draft.days.length - 1} nights · Total INR {(draft.pricePerPerson * draft.travellers).toLocaleString('en-IN')} · {100 - draft.advancePercent}% after the trip</strong>
          </section>
          <section className="itinerary-editor-section" id="itinerary-days"><h2>Day-by-day journey</h2><p>Choose Travel to visit another place, or Leisure to stay where the previous night ended. Shiv Khori is a day trip returning to the starting location. Jammu, Katra, Patnitop and Shiv Khori use illustrative Kashmir journey photos.</p>
            {draft.days.map((day, index) => <fieldset key={day.id} className="itinerary-day-editor"><legend>Day {index + 1}</legend>
              <label>Day {index + 1} type<select value={day.dayType} disabled={index === draft.days.length - 1} onChange={event => changeDay(index, { dayType: event.target.value === 'Leisure' ? 'Leisure' : 'Travel' })}><option>Travel</option><option>Leisure</option></select></label>
              <p>{index === draft.days.length - 1 ? 'Departure day · travel to your departure point.' : `Starts in ${dayStart(draft, index)}${day.dayType === 'Leisure' ? ' · no outstation travel' : ''}`}</p>
              {itineraryRouteLegs(dayStart(draft, index), day.destination, day.overnight, day.dayType).map(leg =>
                <p key={`${leg.from}-${leg.to}`}>{formatItineraryRouteLeg(leg)}. Estimates vary with route, traffic and weather; excludes sightseeing and stops.</p>)}
              <div className="itinerary-fields">
                {index === 0 && <label>Arrival location<select value={draft.arrivalLocation} onChange={event => {
                  const location = event.target.value === 'Jammu' ? 'Jammu' : event.target.value === 'Katra' ? 'Katra' : 'Srinagar'
                  edit(changeArrivalPlan(draft, location, day.dayType === 'Travel' ? day.destination : undefined))
                }}><option>Srinagar</option><option>Jammu</option><option>Katra</option></select></label>}
                <label>{index === draft.days.length - 1 ? 'Departure location' : `Day ${index + 1} destination`}<select value={day.destination} disabled={day.dayType === 'Leisure'} onChange={event => {
                  const destination = event.target.value
                  const overnight = index === draft.days.length - 1 ? '' : suggestedOvernightForDestination(destination, dayStart(draft, index))
                  changeDay(index, { destination, overnight, overnightType: 'Hotel' })
                }}>{(index === draft.days.length - 1 ? ['Srinagar', 'Jammu'] : [...itineraryBuilderDestinations.map(place => place.name), 'Jammu', 'Katra', 'Patnitop', 'Shiv Khori']).map(name => <option key={name}>{name}</option>)}</select></label>
                <label>Day {index + 1} overnight<select value={day.overnight} disabled={index === draft.days.length - 1 || day.dayType === 'Leisure'} onChange={event => changeDay(index, { overnight: event.target.value })}>{index === draft.days.length - 1 && <option value="">No overnight stay</option>}{overnightOptions(draft, index).map(name => <option key={name}>{name}</option>)}</select></label>
                {index < draft.days.length - 1 && <label>Day {index + 1} stay type<select value={day.overnightType} onChange={event => changeDay(index, { overnightType: event.target.value === 'Houseboat' ? 'Houseboat' : 'Hotel' })}><option>Hotel</option>{day.overnight === 'Srinagar' && <option>Houseboat</option>}</select></label>}
                <label>Day {index + 1} title<input value={day.title} maxLength={160} onChange={event => changeDay(index, { title: event.target.value })} /></label>
                <label>Day {index + 1} photo<select value={day.image} onChange={event => changeDay(index, { image: event.target.value })}>{[...new Set([day.image, ...destinationImages(day.destination)])].map((image, i) => <option key={image} value={image}>Website photo {i + 1}</option>)}</select></label>
              </div>
              <img src={day.image} alt={`${day.destination} itinerary illustration`} className="itinerary-photo-thumb" />
              <p>Choose from all available destination photos and the Kashmir scenery gallery (at least eight options). Gallery scenery is illustrative, not a photograph of every stop.</p>
              <label>Day {index + 1} description<textarea value={day.detail} maxLength={800} onChange={event => changeDay(index, { detail: event.target.value })} /></label>
              <label>Day {index + 1} sightseeing (one per line, up to 5)<textarea value={day.bullets.join('\n')} onChange={event => changeDay(index, { bullets: event.target.value.split('\n').slice(0, 5) })} /></label>
              <div className="itinerary-inline-actions">
                <button type="button" className="button button-outline" aria-label={`Move day ${index + 1} up`} disabled={index <= 1 || index === draft.days.length - 1} onClick={() => moveDay(index, -1)}><ArrowUp size={16} /></button>
                <button type="button" className="button button-outline" aria-label={`Move day ${index + 1} down`} disabled={index === 0 || index >= draft.days.length - 2} onClick={() => moveDay(index, 1)}><ArrowDown size={16} /></button>
                <button type="button" className="button button-outline" disabled={draft.days.length <= 2 || index === 0 || index === draft.days.length - 1} onClick={() => {
                  const next = { ...draft, days: draft.days.filter((_, i) => i !== index) }
                  edit(synchronizeItinerary(resizeItinerary(next, next.days.length), draft))
                }}><Trash2 size={16} /> Remove day {index + 1}</button>
              </div>
            </fieldset>)}
          </section>
          <section className="itinerary-editor-section" id="itinerary-hotels"><h2>Hotel stays</h2><p>Hotel and houseboat fields follow each night's stay type above. Choose up to three website properties for each stay; a name box appears only where no website property is listed. Named stays remain subject to availability; category changes do not automatically change the quoted price.</p>
            {!loaded && <p role="status">Loading website hotels...</p>}
            {itineraryStays(draft).map(stay => {
              const groups = groupedStayHotels(draft, hotels, stay.location, stay.propertyType)
              const search = (hotelSearch[stay.key] ?? '').trim().toLowerCase()
              const categoryGroups = stayCategoryGroups(groups, search)
              const listed = groups.matching.length + groups.above.length + groups.below.length
              const selected = selectedStayHotels(draft, hotels, stay.location, stay.propertyType)
              const naming = draft.hotelNames[stay.key] ?? { useCategory: true, name: '' }
              const overrideTier = draft.hotelTiers?.[stay.key]
              const categoryName = itineraryTierNames[stayHotelTier(draft, stay.location, stay.propertyType)]
              const noun = stay.propertyType === 'Houseboat' ? 'houseboats' : 'hotels'
              return <fieldset key={stay.key} className="itinerary-day-editor"><legend>{stay.key} · {stay.nights} {stay.nights === 1 ? 'night' : 'nights'}</legend>
                <label className="itinerary-checkbox"><input type="checkbox" checked={naming.useCategory && !overrideTier} onChange={event => {
                  const hotelTiers = { ...draft.hotelTiers }
                  if (event.target.checked) delete hotelTiers[stay.key]
                  edit({ ...draft, hotelTiers, hotelNames: { ...draft.hotelNames, [stay.key]: { ...naming, useCategory: event.target.checked } } })
                }} />{stay.key}: use package category by default</label>
                <strong>{stayDisplayName(draft, stay.location, stay.propertyType)}</strong>
                {(loaded && listed === 0 || naming.name.trim()) && <label>{stay.location} {stay.propertyType.toLowerCase()} name (optional)<input maxLength={120} value={naming.name} onChange={event => edit({ ...draft, hotelNames: { ...draft.hotelNames, [stay.key]: { useCategory: !event.target.value.trim(), name: event.target.value } } })} placeholder={stayDisplayName({ ...draft, hotelNames: {} }, stay.location, stay.propertyType)} /></label>}
                <p>{naming.useCategory ? `The PDF shows the ${categoryName} category for this stay. Choose website ${noun} below to include their photographs as examples.` : naming.name.trim() ? 'The PDF shows this name instead of unrelated website hotel photos.' : `Selected website hotel photographs appear in the PDF; overnight stays show the ${categoryName} category.`}</p>
                {selected.length > 0 && <p>{selected.length} website {selected.length === 1 ? 'hotel photograph' : 'hotel photographs'} included in the PDF: {selected.map(hotel => `${hotel.name} (${hotelCategoryLabel(hotel.category)})`).join(', ')}.</p>}
                {listed > 0 && <details className="itinerary-hotel-picker"><summary>Choose from website {noun} ({listed})</summary>
                <label className="itinerary-hotel-search"><Search size={16} aria-hidden="true" /><span className="sr-only">Search {stay.location} {noun}</span><input type="search" value={hotelSearch[stay.key] ?? ''} onChange={event => setHotelSearch(current => ({ ...current, [stay.key]: event.target.value }))} placeholder={`Search ${stay.location} ${noun} by name`} /></label>
                <p>{categoryName} package {noun} are listed first, then every other category. Choose up to three.</p>
                {!categoryGroups.length && <p>No {noun} match “{hotelSearch[stay.key]}”.</p>}
                {categoryGroups.map(group => <div key={group.category} className="itinerary-hotel-group">
                  <h4>{hotelCategoryLabel(group.category)}{group.matching && <span> · matches package</span>}</h4>
                  {group.hotels.map(hotel => {
                  const checked = selected.some(value => value.id === hotel.id)
                  return <div key={hotel.id} className="itinerary-hotel-option">
                    <label className="itinerary-checkbox"><input type="checkbox" checked={checked} disabled={!checked && selected.length >= 3} onChange={() => edit({ ...draft, hotelNames: { ...draft.hotelNames, [stay.key]: { useCategory: false, name: '' } }, hotelChoices: { ...draft.hotelChoices, [stay.key]: checked ? selected.filter(value => value.id !== hotel.id).map(value => value.id) : [...selected.map(value => value.id), hotel.id] } })} />{hotel.name}</label>
                    {checked && <><img className="itinerary-photo-thumb" src={draft.hotelPhotos[hotel.id] ?? hotel.image} alt={`${hotel.name} selected photograph`} /><label>{hotel.name} photograph<select value={draft.hotelPhotos[hotel.id] ?? hotel.image} onChange={event => edit({ ...draft, hotelPhotos: { ...draft.hotelPhotos, [hotel.id]: event.target.value } })}>{hotel.gallery.map((photo, i) => <option key={photo} value={photo}>Photo {i + 1}</option>)}</select></label></>}
                  </div>
                })}</div>)}</details>}
              </fieldset>
            })}
            <button type="button" className="button button-outline" onClick={() => { setLoaded(false); setRevision(value => value + 1) }}><RefreshCw size={16} /> Refresh website hotels</button>
          </section>
          <section className="itinerary-editor-section" id="itinerary-checklist"><h2>Inclusions & exclusions</h2>
            <p>Checked = included. Unchecked = excluded. Edit any item's wording or add your own.</p>
            <div className="itinerary-activities-note">
              <p><strong>Activities pricing:</strong> When you enable activities (union cabs, gondola phases), the quantities you specify are automatically calculated and added to the final price. The "Pricing breakdown" section below shows the cost with and without these activities.</p>
            </div>
            <details className="itinerary-package-checklist">
              <summary>Choose package inclusions & exclusions ({packageDetails.inclusions.length} included / {packageDetails.exclusions.length} excluded)</summary>
              <div className="itinerary-package-items">{checklistItems.map((item, index) => <div key={item.id} className="itinerary-package-item">
                <label className="itinerary-checkbox"><input type="checkbox" checked={item.included} onChange={event => edit({ ...draft, packageItems: draft.packageItems.map(value => value.id === item.id ? { ...value, included: event.target.checked } : value) })} />{item.label || `Item ${index + 1}`}</label>
                <label className="sr-only" htmlFor={`package-item-${item.id}`}>Edit item {index + 1} wording</label>
                <input id={`package-item-${item.id}`} maxLength={160} value={item.label} onChange={event => edit({ ...draft, packageItems: draft.packageItems.map(value => value.id === item.id ? { ...value, label: event.target.value } : value) })} />
                <span>{item.included ? 'Included' : 'Excluded'}</span>
                {item.included && item.id === 'shikara' && <div className="itinerary-shikara-duration">
                  <label htmlFor="shikara-duration">Shikara ride duration<select id="shikara-duration" value={String(item.durationMinutes ?? 60)} onChange={event => {
                    const durationMinutes = Number(event.target.value) as 60 | 90
                    edit({ ...draft, packageItems: draft.packageItems.map(value => value.id === item.id ? { ...value, durationMinutes, label: shikaraDurationLabel(durationMinutes) } : value) })
                  }}><option value="60">1 hour (complimentary)</option><option value="90">90 minutes (1.5 hours)</option></select></label>
                </div>}
                {item.included && (item.id === 'pahalgam-union' || item.id === 'zojila-union' || item.id === 'chain-vehicle' || item.id === 'sonamarg-chain') && <div className="itinerary-quantity-control">
                  <label htmlFor={`qty-${item.id}`}>Number of vehicles</label>
                  <input type="number" id={`qty-${item.id}`} min={1} max={100} value={quantityInputs[item.id] ?? String(item.quantity ?? 1)} onChange={event => changeQuantity(item.id, event.target.value)} onBlur={() => normalizeQuantity(item.id)} />
                  <label htmlFor={`price-${item.id}`}>Price per vehicle (INR)</label>
                  <input type="number" id={`price-${item.id}`} min={0} max={1000000} step={1} value={priceInputs[item.id] ?? String(item.pricePerUnit ?? 0)} onChange={event => changeUnitPrice(item.id, event.target.value)} onBlur={() => { if (!priceInputs[item.id]?.trim()) resetUnitPrice(item.id) }} />
                  {item.customPricePerUnit !== undefined && <button type="button" className="button button-outline" onClick={() => resetUnitPrice(item.id)}>Use default (INR {itineraryPackageItems.find(value => value.id === item.id)?.pricePerUnit?.toLocaleString('en-IN')})</button>}
                </div>}
                {item.included && item.id === 'gondola' && item.childOptions && <div className="itinerary-gondola-options">
                  <label className="itinerary-checkbox">
                    <input type="checkbox" checked={item.childOptions.find(o => o.id === 'gondola-phase1')?.selected ?? false} onChange={event => edit({ ...draft, packageItems: draft.packageItems.map(value => value.id === item.id && value.childOptions ? { ...value, childOptions: value.childOptions.map(opt => opt.id === 'gondola-phase1' ? { ...opt, selected: event.target.checked } : opt) } : value) })} />
                    Phase 1 (INR {gondolaPhasePrices.phase1.toLocaleString('en-IN')} per person)
                  </label>
                  <label className="itinerary-checkbox">
                    <input type="checkbox" checked={item.childOptions.find(o => o.id === 'gondola-phase2')?.selected ?? false} onChange={event => edit({ ...draft, packageItems: draft.packageItems.map(value => value.id === item.id && value.childOptions ? { ...value, childOptions: value.childOptions.map(opt => opt.id === 'gondola-phase2' ? { ...opt, selected: event.target.checked } : opt.id === 'gondola-phase1' && event.target.checked ? { ...opt, selected: true } : opt) } : value) })} />
                    Phase 1 &amp; 2 (INR {gondolaPhasePrices.phase2.toLocaleString('en-IN')} total per person)
                  </label>
                  <div className="itinerary-quantity-control">
                    <label htmlFor={`qty-${item.id}`}>Number of Gondola guests</label>
                    <input type="number" id={`qty-${item.id}`} value={getGuestDistribution(draft).total} readOnly />
                  </div>
                  <p className="itinerary-gondola-price-note"><strong>Gondola tickets:</strong> INR {gondolaPhasePrices.phase1.toLocaleString('en-IN')} per person for Phase 1; INR {gondolaPhasePrices.phase2.toLocaleString('en-IN')} per person for Phase 1 &amp; 2. Subject to availability; charged separately from the package total.</p>
                </div>}
                <button type="button" className="button button-outline" aria-label={`Remove item ${index + 1}`} disabled={draft.packageItems.length <= 1} onClick={() => edit({ ...draft, packageItems: draft.packageItems.filter(value => value.id !== item.id) })}><Trash2 size={16} /></button>
              </div>)}</div>
              <button type="button" className="button button-outline" disabled={draft.packageItems.length >= 40} onClick={() => edit({ ...draft, packageItems: [...draft.packageItems, { id: crypto.randomUUID(), label: 'Custom package item', included: false, quantity: 1 }] })}><Plus size={16} /> Add package item</button>
            </details>
            <button type="button" className="button button-outline" onClick={() => edit({ ...draft, days: draft.days.map(day => ({ ...day, bullets: textLines(day.bullets.join('\n')) })) })}>Remove blank sightseeing lines</button>
          </section>
          <section className="itinerary-editor-section" id="itinerary-tips"><h2>Before you travel</h2>{draft.tips.map((tip, index) => <div key={index} className="itinerary-day-editor"><label>Tip {index + 1} heading<input value={tip.title} maxLength={160} onChange={event => edit({ ...draft, tips: draft.tips.map((value, i) => i === index ? { ...value, title: event.target.value } : value) })} /></label><label>Tip {index + 1} advice<textarea value={tip.detail} maxLength={250} onChange={event => edit({ ...draft, tips: draft.tips.map((value, i) => i === index ? { ...value, detail: event.target.value } : value) })} /></label><button type="button" className="button button-outline" onClick={() => edit({ ...draft, tips: draft.tips.filter((_, i) => i !== index) })}>Remove tip</button></div>)}
            <button type="button" className="button button-outline" disabled={draft.tips.length >= 8} onClick={() => edit({ ...draft, tips: [...draft.tips, { title: 'Travel tip', detail: 'Add your advice here.' }] })}>Add travel tip</button>
            <h3>Terms and conditions</h3>
            <p>These terms are included in every itinerary PDF, even if all travel tips are removed.</p>
            {itineraryTerms.map(term => <div key={term.title}><strong>{term.title}</strong><p>{term.detail}</p></div>)}
          </section>
          <section className="itinerary-editor-section"><h2>Pricing breakdown</h2>
            <p>Compare the base package price with the total price when activities (gondola, union cabs, etc.) are included. The left tile shows the core package; the right tile (if activities are selected) shows the total with activities added.</p>
            {(() => {
              const pricing = getPackagePricing(draft)
              const activitiesSummary = getActivitiesSummary(draft)
              const amount = (value: number) => value.toLocaleString('en-IN', { maximumFractionDigits: 0 })
              const gondola = draft.packageItems.find(item => item.id === 'gondola' && item.included)
              const gondolaPhase2 = gondola?.childOptions?.some(option => option.id === 'gondola-phase2' && option.selected)
              const gondolaSelected = gondola?.childOptions?.some(option => option.selected)
              const gondolaRate = gondolaPhase2 ? gondolaPhasePrices.phase2 : gondolaPhasePrices.phase1
              const pricedActivitiesSummary = activitiesSummary.split(', ').filter(activity => !activity.startsWith('Gulmarg Gondola tickets')).join(', ')
              
              return <div className="itinerary-pricing-tiles">
                <div className="itinerary-price-tile">
                  <h3>Package price (without activities)</h3>
                  {pricing.distribution.numAdults > 0 && <p className="itinerary-price-per-person">INR {amount(pricing.adult)} per adult</p>}
                  {pricing.distribution.numChildren > 0 && <p className="itinerary-price-per-person">INR {amount(pricing.child)} per child</p>}
                  <p className="itinerary-price-total">Total: INR {amount(pricing.baseTotal)}</p>
                </div>
                {pricing.activityTotal > 0 && <div className="itinerary-price-tile itinerary-price-tile-active">
                  <h3>Total with activities included</h3>
                  {pricing.distribution.numAdults > 0 && <p className="itinerary-price-per-person">INR {amount(pricing.adultWithActivities)} per adult</p>}
                  {pricing.distribution.numChildren > 0 && <p className="itinerary-price-per-person">INR {amount(pricing.childWithActivities)} per child</p>}
                  <p className="itinerary-price-total">Total: INR {amount(pricing.totalWithActivities)}</p>
                  <p className="itinerary-activities-included"><strong>Included activities:</strong> {pricedActivitiesSummary}</p>
                </div>}
                {gondola && gondolaSelected && <div className="itinerary-gondola-price-note itinerary-gondola-price-breakdown">
                  <strong>Gulmarg Gondola tickets (subject to availability)</strong>
                  <span>Phase 1: INR {amount(gondolaPhasePrices.phase1)} per person · Phase 1 &amp; 2: INR {amount(gondolaPhasePrices.phase2)} per person</span>
                  <span>Selected: {gondolaPhase2 ? 'Phase 1 & 2' : 'Phase 1'} · {pricing.distribution.total} tickets · INR {amount(gondolaRate * pricing.distribution.total)} total, separate from the package price.</span>
                </div>}
              </div>
            })()}
          </section>
        </fieldset>
        <aside className="itinerary-builder-preview" id="itinerary-preview" aria-label="PDF preview">
          <h2>Live PDF preview</h2>
          <p>Same forest-green and gold design. Pages expand automatically for longer journeys and more hotel destinations.</p>
          {validationError && <div className="itinerary-validation" role="status">
            <strong>PDF not ready. Complete these details:</strong>
            <ul>{problems.map(problem => <li key={`${problem.section}-${problem.message}`}><a href={`#${problem.section}`}>{problem.message}</a></li>)}</ul>
          </div>}
          {previewError && <p className="enquiry-error" role="alert">{previewError} <button type="button" onClick={() => setRevision(value => value + 1)}>Retry preview</button></p>}
          {(!previewCurrent || rendering) && !validationError && !previewError && <p role="status">{loaded ? 'Updating PDF preview...' : 'Waiting for hotel data...'}</p>}
          {preview && !validationError && <>
            {previewCurrent && <>
              <a className="button button-dark" href={preview.url} download={itineraryPdfFilename(draft.guestName)} onClick={() => setDownloadedFingerprint(fingerprint)}><Download size={16} /> Download itinerary PDF</a>
              <button type="button" className="button button-outline" disabled={sharing} onClick={shareItinerary}><Share2 size={16} /> {sharing ? 'Sharing...' : 'Share itinerary PDF'}</button>
              {!canSharePdf(preview.file) && <p>This browser has no PDF share menu. Open this page in a supported mobile browser to share without downloading. Tap Share for details.</p>}
              {shareError && <p className="enquiry-error" role="alert">{shareError}</p>}
            </>}
            <a className="text-link" href={preview.url} target="_blank" rel="noreferrer">Open full-size PDF</a>
            <iframe className={previewCurrent ? undefined : 'is-updating'} src={preview.url} title="Itinerary PDF preview" />
          </>}
        </aside>
      </div>
    </>}
  </section>
}
