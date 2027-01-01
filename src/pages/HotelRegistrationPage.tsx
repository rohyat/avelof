import BackButton from '../components/BackButton'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, ArrowRight, Building2, Check, FileImage, Handshake, Heart, RefreshCw, Sailboat, Sparkles, Trash2 } from 'lucide-react'
import SubmissionProgress from '../components/SubmissionFeedback'
import PartnerPhotoEditor from '../components/PartnerPhotoEditor'
import UploadedPhoto from '../components/UploadedPhoto'
import { amenitiesFor, amenityGroups, categoriesFor, categoryTagline, highlightOptionsFor, hotelAreaOptions, hotelCategoryOptionLabel, hotelLocationLabel, propertyTypeOf, propertyTypes } from '../data/hotelRegistration'
import type { PropertyType } from '../data/hotelRegistration'
import RegistrationReceipt from '../components/RegistrationReceipt'
import RegistrationForm from '../components/RegistrationForm'
import PartnerRegistrationLayout from '../components/PartnerRegistrationLayout'
import HotelFeature from '../components/HotelFeature'
import OwnerPushNotifications from '../components/OwnerPushNotifications'
import AdminSectionNav from '../components/AdminSectionNav'
import NumberStepper from '../components/NumberStepper'
import { heatingSystemOptions, heatingSystemsOf, hotelCategoryLabel, hotelPhotoCount, hotelRoomRateBasis, hotelStatusLabels, primaryHeating, roomDetailsOnRequest, roomTypesFor } from '../data/hotelRegistration'
import type { HeatingSystem } from '../data/hotelRegistration'
import { hotelLocationsByRegion, listingRegion, regionBasePath, regions } from '../data/regions'
import type { Region } from '../data/regions'
import { hotelPriceSchema, hotelStatusSchema, hotelSubmissionSchema } from '../services/hotelSchema'
import type { AdminHotel, HotelRoomRate, HotelStatus } from '../services/hotelSchema'
import { compressHotelPhotos, deleteHotel, hotelErrorText, HotelError, loadAdminHotels, lookupHotel, moderateHotel, saveHotel, selectedHotelRoom, updateHotel } from '../services/hotelService'
import type { HotelReceipt, OwnerHotel } from '../services/hotelService'
import MapLocationLink from '../components/MapLocationLink'
import { locationFields, mapCoordinates } from '../services/mapLocation'
import type { MapCoordinates } from '../services/mapLocation'

const roomRateFieldId = (roomType: string) => roomType.toLowerCase().replace(/[^a-z0-9]+/g, '-')
const heatingFields = (heatingSystems: HeatingSystem[]) => ({ heating: primaryHeating(heatingSystems), heatingSystems, hotColdAc: heatingSystems.includes('Hot & cold AC') })
// Wait a tick so React can render options that depend on the choice (e.g. locations for a region).
const advanceFrom = (input: HTMLInputElement) => window.setTimeout(() => {
  const stops = Array.from(input.form?.querySelectorAll<HTMLElement>('.form-step, .form-stop') ?? [])
  const next = stops[stops.indexOf(input.closest<HTMLElement>('.form-step') as HTMLElement) + 1]
  if (!next) return
  next.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' })
  next.querySelector<HTMLInputElement>('input:not([type]), input[type=text], input[type=tel]')?.focus({ preventScroll: true })
}, 80)

export default function HotelRegistrationPage({ editing, accessCode, onCancel }: { editing?: OwnerHotel; accessCode?: string; onCancel?: () => void } = {}) {
  const [photos, setPhotos] = useState<Blob[]>([])
  const photoInput = useRef<HTMLInputElement>(null)
  const [processing, setProcessing] = useState(Boolean(editing))
  const [retainedPhotos, setRetainedPhotos] = useState<number[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [photoError, setPhotoError] = useState('')
  const [photoNotice, setPhotoNotice] = useState('')
  const [receipt, setReceipt] = useState<HotelReceipt | null>(null)
  const [propertyType, setPropertyType] = useState<PropertyType>(editing ? propertyTypeOf(editing) : 'Hotel')
  // Partners no longer enter prices; edits keep any rates AVELOF already reviewed.
  const pricesOnRequest = editing ? editing.pricesOnRequest ?? false : true
  const houseboat = propertyType === 'Houseboat'
  const noun = houseboat ? 'houseboat' : 'hotel'
  const Noun = houseboat ? 'Houseboat' : 'Hotel'
  const [destination, setDestination] = useState(editing?.location ?? '')
  const [region, setRegion] = useState<Region>(editing ? listingRegion(editing) : 'Kashmir')
  const [area, setArea] = useState(() => editing?.exactLocation ? hotelAreaOptions(editing.location, propertyTypeOf(editing)).includes(editing.exactLocation) ? editing.exactLocation : 'custom' : '')
  const [customArea, setCustomArea] = useState(() => editing?.exactLocation && !hotelAreaOptions(editing.location, propertyTypeOf(editing)).includes(editing.exactLocation) ? editing.exactLocation : '')
  function choosePropertyType(next: PropertyType) {
    setPropertyType(next)
    setRegion('Kashmir')
    setDestination(next === 'Houseboat' ? 'Srinagar' : '')
    setArea(''); setCustomArea('')
  }
  const coordinates = mapCoordinates(editing ?? {})
  const pending = useRef({ fingerprint: '', id: crypto.randomUUID() })
  const inFlight = useRef(false)
  const photoVersion = useRef(0)
  const legacyRooms = Boolean(editing && !editing.roomRates)
  const highlights = [...new Set([...highlightOptionsFor(propertyType), ...(editing?.highlights ?? [])])]

  async function selectPhotos(files: File[]) {
    const version = ++photoVersion.current
    setProcessing(true)
    setPhotoError('')
    setPhotoNotice(files.length > hotelPhotoCount ? `You selected ${files.length} photos. Only the first ${hotelPhotoCount} will be uploaded.` : '')
    setPhotos([])
    try {
      const compressed = await compressHotelPhotos(files)
      if (photoVersion.current === version) setPhotos(compressed)
    } catch (failure) { if (photoVersion.current === version) setPhotoError(hotelErrorText(failure)) }
    finally { if (photoVersion.current === version) setProcessing(false) }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (inFlight.current || processing) return
    setError('')
    if ((!editing && !photos.length) || photoError) { setError(`Select at least one valid ${noun} photo before submitting.`); return }
    const fields = new FormData(event.currentTarget)
    const keptPrice = (roomType: string) => pricesOnRequest ? 0 : editing?.roomRates?.find((room) => room.roomType === roomType)?.price ?? 0
    // Room types are no longer collected; new stays use "to be confirmed" and edits keep their existing rooms.
    const roomRates: HotelRoomRate[] = legacyRooms ? [] : (fields.getAll('roomTypeChoice') as string[]).map((roomType) => ({ ...editing?.roomRates?.find((room) => room.roomType === roomType), roomType: roomType as HotelRoomRate['roomType'], price: keptPrice(roomType) }))
    if (!legacyRooms && !roomRates.length) roomRates.push({ roomType: roomDetailsOnRequest, price: 0 })
    const pricedRoomRates = roomRates.filter(({ price }) => price > 0)
    const details = {
      name: fields.get('name'), contactName: editing?.contactName ?? '', phone: fields.get('phone'),
      propertyType, category: fields.get('category'), location: destination, region,
      exactLocation: area === 'custom' ? customArea.trim() : area || undefined,
      ...locationFields(coordinates),
      description: editing ? fields.get('description') : `${String(fields.get('category'))} ${houseboat ? `on ${area} in ` : 'accommodation in '}${destination}.`,
      price: legacyRooms ? pricesOnRequest ? 0 : editing?.price ?? 0 : pricedRoomRates.length ? Math.min(...pricedRoomRates.map(({ price }) => price)) : 0,
      ...(pricesOnRequest ? { pricesOnRequest: true } : {}),
      ...(!legacyRooms ? { roomRates } : {}),
      mealPlan: legacyRooms && editing?.breakfastPrice === undefined ? editing?.mealPlan : 'Room only',
      ...(!editing || editing.breakfastPrice !== undefined ? { breakfastPrice: pricesOnRequest ? 0 : editing?.breakfastPrice ?? 0, dinnerPrice: pricesOnRequest ? 0 : editing?.dinnerPrice ?? 0 } : {}),
      extraBedPrice: pricesOnRequest ? 0 : editing?.extraBedPrice ?? 0,
      ...heatingFields(fields.getAll('heating') as HeatingSystem[]), amenities: fields.getAll('amenities'),
      highlights: fields.getAll('highlights'),
      roomTypes: legacyRooms ? String(fields.get('legacyRoomTypes')).split('\n').map((room) => room.trim()).filter(Boolean) : roomRates.map(({ roomType, count }) => count === undefined ? roomType : `${roomType} (${count} ${count === 1 ? 'room' : 'rooms'})`),
      checkIn: fields.get('checkIn'), checkOut: fields.get('checkOut'), totalRooms: legacyRooms ? Number(fields.get('totalRooms')) : roomRates.reduce((total, { count }) => total + (count ?? 0), 0),
      publicationConsent: fields.has('publicationConsent'), website: fields.get('website') ?? '',
    }
    const fingerprint = JSON.stringify({ details, photoVersion: photoVersion.current, retainedPhotos })
    if (pending.current.fingerprint && pending.current.fingerprint !== fingerprint) pending.current.id = crypto.randomUUID()
    pending.current.fingerprint = fingerprint
    const parsed = hotelSubmissionSchema.safeParse({ ...details, id: editing?.id ?? pending.current.id })
    if (!parsed.success) { setError(parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join(' ')); return }
    inFlight.current = true
    setBusy(true)
    try {
      if (editing) {
        if (!accessCode) throw new HotelError('Check your status again before editing.', 401)
        setReceipt(await updateHotel(parsed.data, editing.version, accessCode, photos, retainedPhotos))
      } else setReceipt(await saveHotel(parsed.data, photos))
    }
    catch (failure) { setError(hotelErrorText(failure)) }
    finally { inFlight.current = false; setBusy(false) }
  }

  return <PartnerRegistrationLayout kind="hotel" editing={Boolean(editing)}>
    {receipt ? <RegistrationReceipt kind="Hotel" reference={receipt.hotelId} accessCode={receipt.accessCode}>
      <h2>{editing ? `Your ${noun} changes have been saved.` : `Your ${noun} registration has been saved.`}</h2><p>Status: {hotelStatusLabels[receipt.status]}. {editing && `Your ${noun} is hidden publicly until AVELOF approves these changes. `}This is not a confirmed listing or booking.</p>
      <dl className="hotel-receipt"><div><dt>Hotel ID</dt><dd>{receipt.hotelId}</dd></div><div><dt>Status access code</dt><dd>{receipt.accessCode}</dd></div></dl>
      <p>Your status code uses the first four letters of the hotel name and the last four digits of the registered phone number.</p>
      {editing ? <button className="button button-dark" type="button" onClick={onCancel}>Check hotel status <ArrowRight size={16} /></button> : <Link className="button button-dark" to="/hotel-status">Check hotel status <ArrowRight size={16} /></Link>}
    </RegistrationReceipt> : <RegistrationForm className="review-submission-form hotel-registration-form" onSubmit={submit} aria-busy={busy}>
      <fieldset disabled={busy} className="registration-fields">
        <section className="hotel-form-fields registration-section" aria-labelledby="hotel-property-title">
        <div className="registration-section-heading"><span>01</span><div><h2 id="hotel-property-title">Your property</h2><p>A few essentials about your {noun} and how we can reach you.</p></div></div>
        <fieldset className="property-type-choice form-step review-text-field"><legend>Property type</legend>{propertyTypes.map((type) => { const TypeIcon = type === 'Houseboat' ? Sailboat : Building2; return <label key={type}><input type="radio" name="propertyType" value={type} checked={propertyType === type} disabled={Boolean(editing)} onChange={() => choosePropertyType(type)} onClick={(event) => advanceFrom(event.currentTarget)} /><span className="property-type-icon"><TypeIcon size={22} aria-hidden="true" /></span><span className="property-type-text"><strong>{type}</strong><small>{type === 'Houseboat' ? 'On Dal, Nigeen or Jhelum' : 'Hotel, resort or guest house'}</small></span><span className="property-type-check" aria-hidden="true"><Check size={14} /></span></label> })}{houseboat && <small className="review-text-field">Houseboats are listed in Srinagar on Dal Lake, Nigeen Lake or the Jhelum River.</small>}</fieldset>
        {editing && <p className="privacy-note review-text-field">Editing {editing.hotelId}. Saving hides this listing until AVELOF approves it again. If you change the hotel name or phone, keep the updated access code shown after saving.</p>}
        <fieldset className="form-step form-text-card review-text-field"><legend>Basic details</legend>
        <label>{Noun} name<input name="name" maxLength={120} required defaultValue={editing?.name} /></label>
        <label>Phone number<input name="phone" type="tel" autoComplete="tel" maxLength={30} required placeholder="10-digit Indian phone number" defaultValue={editing?.phone} /><small>Will not be displayed publicly. One {noun} per phone number; you also use it to check your status.</small></label>
        </fieldset>
        <fieldset className="chip-field form-step review-text-field"><legend>Region</legend><div className="choice-chips">{regions.map((value) => <label key={value}><input type="radio" name="region" value={value} checked={region === value} disabled={houseboat} onChange={() => { setRegion(value); setDestination(''); setArea(''); setCustomArea('') }} onClick={(event) => advanceFrom(event.currentTarget)} /><span>{value}</span></label>)}</div></fieldset>
        <fieldset className="chip-field form-step review-text-field"><legend>Location</legend><div className="choice-chips">{(houseboat ? ['Srinagar'] : hotelLocationsByRegion[region]).map((location) => <label key={location}><input type="radio" name="location" value={location} required checked={destination === location} disabled={houseboat} onChange={() => { setDestination(location); setArea(''); setCustomArea('') }} onClick={(event) => advanceFrom(event.currentTarget)} /><span>{location}</span></label>)}</div></fieldset>
        <fieldset className="chip-field form-step review-text-field" aria-describedby="hotel-area-help"><legend>{houseboat ? 'Lake or river' : 'Exact area'}</legend>{destination ? <><div className="choice-chips">{[...hotelAreaOptions(destination, propertyType), ...(houseboat ? [] : ['custom'])].map((value) => <label key={value}><input type="radio" name="areaChoice" value={value} required={!editing || Boolean(editing.exactLocation)} checked={area === value} onChange={() => { setArea(value); setCustomArea('') }} onClick={(event) => advanceFrom(event.currentTarget)} /><span>{value === 'custom' ? 'Other area' : value}</span></label>)}</div></> : <p className="chip-field-hint">Choose a location first.</p>}<small id="hotel-area-help">Shown publicly to help guests understand where your {noun} is situated.</small></fieldset>
        {area === 'custom' && <label className="form-stop review-text-field">Specify exact location<input name="customArea" required maxLength={120} value={customArea} onChange={(event) => setCustomArea(event.target.value)} placeholder="Enter the area or nearby landmark" /></label>}
        <fieldset key={propertyType} className="chip-field form-step review-text-field"><legend>{houseboat ? 'Houseboat category' : 'AVELOF category'}</legend><div className="category-cards">{categoriesFor(propertyType, editing?.category).map((category) => {
          const label = hotelCategoryOptionLabel(category, editing?.category)
          const stars = Number(/(\d)-star/.exec(category)?.[1] ?? 0)
          return <label key={category}><input type="radio" name="category" value={category} required defaultChecked={editing?.category === category} onClick={(event) => advanceFrom(event.currentTarget)} /><span className="category-card-name">{label.replace(/\s*-\s*\d-star.*$/, '')}{categoryTagline(category) && <em className="category-card-tag">{categoryTagline(category)}</em>}</span>{stars > 0 && <span className="category-card-stars"><span aria-hidden="true">{'★'.repeat(stars)}</span><span className="category-card-rating">{stars} star</span></span>}</label>
        })}</div><small>{houseboat ? 'Choose the category that best describes your houseboat. These are AVELOF categories, not official grades.' : 'Our accommodation categories are not official star certifications.'}</small></fieldset>
        {editing && <label className="review-text-field">{Noun} description<textarea name="description" required minLength={20} maxLength={1600} defaultValue={editing.description} /></label>}
        {legacyRooms && <><input type="hidden" name="legacyRoomTypes" value={editing?.roomTypes.join('\n')} /><input type="hidden" name="totalRooms" value={editing?.totalRooms ?? 0} /></>}
        <div className="privacy-note review-text-field hotel-partnership-note">
          <strong>Let's grow together</strong>
          <ul>
            <li><Heart size={16} aria-hidden="true" /><span>AVELOF is a local Kashmiri brand, created to help local {houseboat ? 'houseboats' : 'hotels'} reach more travellers.</span></li>
            <li><Sparkles size={16} aria-hidden="true" /><span>No rates or room details are needed to register. Our team will call you to discuss them after reviewing your {noun}.</span></li>
            <li><Handshake size={16} aria-hidden="true" /><span>Registration is free and your {noun} goes live only after approval.</span></li>
          </ul>
        </div>
        </section>
        <section className="hotel-form-fields registration-section" aria-labelledby="hotel-facilities-title">
        <div className="registration-section-heading"><span>02</span><div><h2 id="hotel-facilities-title">The stay experience</h2><p>The comforts and little details guests can look forward to.</p></div></div>
        {!legacyRooms && <fieldset className="chip-field form-step review-text-field"><legend>Room types available</legend><div className="choice-chips">{roomTypesFor(area).map((roomType) => <label key={roomType}><input type="checkbox" name="roomTypeChoice" value={roomType} defaultChecked={editing?.roomRates?.some((room) => room.roomType === roomType)} /><HotelFeature label={`${roomType} room`} /></label>)}</div><small>Select every room type you offer. No prices needed.</small></fieldset>}
        <fieldset className="chip-field hotel-heating form-step review-text-field"><legend>Heating &amp; cooling</legend><div className="choice-chips">{heatingSystemOptions.map((option) => <label key={option}><input type="checkbox" name="heating" value={option} defaultChecked={editing ? heatingSystemsOf(editing).includes(option) : false} /><HotelFeature label={option} /></label>)}</div><small>Select every option your {noun} offers.</small></fieldset>
        <fieldset className="form-step form-text-card review-text-field"><legend>Check-in &amp; check-out</legend>
        <label>Check-in time<input name="checkIn" type="time" required defaultValue={editing?.checkIn ?? '14:00'} /></label>
        <label>Check-out time<input name="checkOut" type="time" required defaultValue={editing?.checkOut ?? '11:00'} /></label>
        </fieldset>
        <fieldset className="hotel-choice-group form-step review-text-field"><legend>Amenities available</legend>{editing?.amenities.filter((amenity) => !amenitiesFor(propertyType).includes(amenity)).map((amenity) => <input key={amenity} type="hidden" name="amenities" value={amenity} />)}{amenityGroups.map((group) => {
          const items = group.items.filter((amenity) => amenitiesFor(propertyType).includes(amenity))
          return items.length ? <div className="choice-group" key={group.title}><h3>{group.title}</h3><div className="choice-chips">{items.map((amenity) => <label key={amenity}><input type="checkbox" name="amenities" value={amenity} defaultChecked={editing?.amenities.includes(amenity)} /><HotelFeature label={amenity} /></label>)}</div></div> : null
        })}<small>Select only what you provide.</small></fieldset>
        <fieldset className="hotel-choice-group hotel-highlights form-step review-text-field"><legend>Major highlights</legend><div className="choice-chips">{highlights.map((highlight) => <label key={highlight}><input type="checkbox" name="highlights" value={highlight} defaultChecked={editing?.highlights.includes(highlight)} /><HotelFeature label={highlight} /></label>)}</div><small>Choose 1 to 8 that best describe your {noun}. They appear in your approved listing.</small></fieldset>
        </section>
        <section className="hotel-form-fields registration-section" aria-labelledby="hotel-photos-title">
        <div className="registration-section-heading"><span>03</span><div><h2 id="hotel-photos-title">Photos & final check</h2><p>Give travellers a feel for your property, then send it for review.</p></div></div>
        {editing ? <PartnerPhotoEditor kind="hotel" id={editing.id} accessCode={accessCode ?? ''} version={editing.version} onChange={(next, retained, blocked) => { photoVersion.current++; setPhotos(next); setRetainedPhotos(retained); setProcessing(blocked) }} /> : <>
        <label className="review-text-field photo-upload-field"><span className="photo-upload-heading"><FileImage size={24} aria-hidden="true" /> {Noun} photos (1-5 required)</span><small>Choose photos to upload. If you select more than five, only the first five are used. Use the X on a preview to remove it.</small><input ref={photoInput} aria-label={`${Noun} photos (1-5 required)`} name="photos" type="file" accept="image/jpeg,image/png,image/webp" multiple required={!photos.length} onChange={(event) => void selectPhotos(Array.from(event.target.files ?? []))} /><small>JPEG, PNG or WebP; original files up to 5 MB each. Photos retain up to 1920 px and are compressed to at most 1 MB each; original metadata is removed.</small></label>
        <p role="status" className="review-text-field">{photoNotice} {processing ? 'Preparing photos...' : photos.length ? `${photos.length} ${photos.length === 1 ? 'photo ready' : 'photos ready'} to upload.` : ''}</p>
        {photoError && <p className="enquiry-error review-text-field" role="alert">{photoError}</p>}
        <div className="hotel-photo-grid review-text-field">{photos.map((photo, index) => <UploadedPhoto key={index} photo={photo} alt={`Selected hotel photo ${index + 1}`} removeLabel={`Remove hotel photo ${index + 1}`} disabled={processing || busy} onRemove={() => {
          photoVersion.current++
          setPhotos((current) => current.filter((_, position) => position !== index))
          setPhotoNotice(''); setError('')
          if (photoInput.current) photoInput.current.value = ''
        }} />)}</div>
        </>}
        <label className="enquiry-honeypot" aria-hidden="true">Website<input name="website" tabIndex={-1} autoComplete="off" /></label>
        <label className="review-consent"><input name="publicationConsent" type="checkbox" required /><span>I am authorised to register this property and publish these photos. I consent to publication of approved {noun} details and photos{coordinates ? ', as well as the existing map pin' : ''}. My phone number will not be displayed publicly. I will not upload guest faces, identity documents or payment information.</span></label>
        {error && <p className="enquiry-error review-text-field" role="alert">{error}</p>}
        {busy && <p className="review-text-field" role="status">Uploading photos and saving your {noun} registration. Please keep this page open.</p>}
        <button className="button button-dark" disabled={processing || (!editing && !photos.length)} type="submit">{busy ? 'Saving registration...' : editing ? 'Save changes for approval' : `Submit ${noun} for approval`} <ArrowRight size={16} /></button>
        {editing && <button className="button button-outline" type="button" onClick={onCancel}>Cancel editing</button>}
        <p className="registration-submit-note">Your {noun} will not appear publicly until AVELOF approves it.</p>
        </section>
      </fieldset>
    </RegistrationForm>}
    {busy && <SubmissionProgress title={`Saving your ${noun} registration`}>Uploading photos and saving your {noun} details. Please keep this page open until you see your receipt.</SubmissionProgress>}
  </PartnerRegistrationLayout>
}

export function HotelStatusPage() {
  const [hotel, setHotel] = useState<OwnerHotel | null>(null)
  const [accessCode, setAccessCode] = useState('')
  const [editing, setEditing] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const inFlight = useRef(false)
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (inFlight.current) return
    const fields = new FormData(event.currentTarget)
    setHotel(null); setAccessCode(''); setEditing(false); setError(''); setBusy(true); inFlight.current = true
    try {
      const code = String(fields.get('accessCode')).trim().toUpperCase()
      setHotel(await lookupHotel(String(fields.get('identifier')), code))
      setAccessCode(code)
    }
    catch (failure) { setError(hotelErrorText(failure)) }
    finally { setBusy(false); inFlight.current = false }
  }
  if (editing && hotel) return <HotelRegistrationPage key={`${hotel.id}-${hotel.version}`} editing={hotel} accessCode={accessCode} onCancel={() => { setEditing(false); setHotel(null); setAccessCode('') }} />
  return <section className="enquiry-access-page page-width">
    <Link className="text-link" to="/register-hotel"><ArrowLeft size={16} /> Hotel registration</Link>
    <div className="enquiry-access-heading"><BackButton /><div><p className="eyebrow">Already registered?</p><h1>Edit your hotel details</h1><p>Enter your hotel ID or registered phone and the status access code received after submission to check your status and edit your details.</p></div></div>
    <form className="review-submission-form" onSubmit={submit}>
      <label>Hotel ID or phone number<input name="identifier" maxLength={80} required autoComplete="off" /></label>
      <label>Status access code<input name="accessCode" maxLength={12} minLength={5} required autoComplete="off" /></label>
      <button type="submit" className="button button-dark" disabled={busy}>{busy ? 'Checking...' : 'Check status'}</button>
    </form>
    {error && <p className="enquiry-error" role="alert">{error}</p>}
    {hotel && <section className="admin-review-record hotel-owner-status" aria-label="Hotel submission status">
      <h2>{hotel.name}</h2><p className="hotel-identifier">{hotel.hotelId}</p><p role="status">{hotelStatusLabels[hotel.status]}</p>
      <p>{listingRegion(hotel)} · {hotelLocationLabel(hotel)} · {hotelCategoryLabel(hotel.category)}</p><p>{hotel.description}</p>
      <p>{hotel.status === 'approved' ? 'Published' : 'Current'} rate: {hotel.price > 0 ? `INR ${hotel.price.toLocaleString('en-IN')}` : 'Price on request'} {hotelRoomRateBasis(selectedHotelRoom(hotel)?.roomType)}.</p>
      <p>{hotel.mealPlan}</p>
      {hotel.roomRates && <ul>{hotel.roomRates.map((room) => <li key={room.roomType}>{room.roomType}: {room.price > 0 ? `INR ${room.price.toLocaleString('en-IN')}` : 'Price on request'} {hotelRoomRateBasis(room.roomType)}</li>)}</ul>}
      {hotel.pricesOnRequest ? <p>Breakfast, dinner and extra bed: Ask for price.</p> : <>{hotel.breakfastPrice !== undefined && <p>Base optional breakfast: INR {hotel.breakfastPrice}; dinner: INR {hotel.dinnerPrice}, for 2 people. Family rooms cover 4 people and use twice each meal charge.</p>}<p>Extra bed: {hotel.extraBedPrice ? `INR ${hotel.extraBedPrice.toLocaleString('en-IN')} per room per night without meals` : 'Not offered'}.</p></>}
      <p>Heating &amp; cooling: {heatingSystemsOf(hotel).join(', ') || 'None'}. Hot &amp; cold AC: {hotel.hotColdAc ? 'Yes' : 'No'}. Amenities: {hotel.amenities.join(', ') || 'None selected'}.</p>
      <ul>{hotel.highlights.map((point) => <li key={point}>{point}</li>)}</ul>
      {hotel.status === 'approved' ? <Link className="text-link" to={`${regionBasePath(listingRegion(hotel))}/hotels/${hotel.id}`}>View approved listing <ArrowRight size={16} /></Link> : <p>This property is not publicly listed.</p>}
      <p>Saving edits returns your registration to awaiting approval and hides it publicly until AVELOF approves it again.</p>
      <button className="button button-dark" type="button" onClick={() => setEditing(true)}>Edit hotel details</button>
    </section>}
  </section>
}

function AdminHotelRecord({ hotel, disabled, onSave, onDelete }: { hotel: AdminHotel; disabled: boolean; onSave: (hotel: AdminHotel, status: HotelStatus, price: number, note: string, breakfast?: number, dinner?: number, roomRates?: HotelRoomRate[], coordinates?: MapCoordinates | null, hotColdAc?: boolean, extraBed?: number, pricesOnRequest?: boolean) => Promise<void>; onDelete: (hotel: AdminHotel) => Promise<void> }) {
  const [note, setNote] = useState(hotel.ownerNote)
  const [status, setStatus] = useState<HotelStatus>(hotel.status)
  const [pricesOnRequest, setPricesOnRequest] = useState(hotel.pricesOnRequest ?? false)
  const [error, setError] = useState('')
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const roomRates = hotel.roomRates?.map((room) => ({ ...room, price: pricesOnRequest ? 0 : Number(fields.get(`roomPrice_${roomRateFieldId(room.roomType)}`)) }))
    const pricedRoomRates = roomRates?.filter(({ price }) => price > 0) ?? []
    const parsed = hotelPriceSchema.safeParse(pricesOnRequest ? 0 : roomRates ? pricedRoomRates.length ? Math.min(...pricedRoomRates.map(({ price }) => price)) : 0 : Number(fields.get('price')))
    if (!parsed.success) { setError('Enter a rate from INR 0 to INR 1,000,000 with at most two decimal places.'); return }
    setError('')
    if (roomRates?.some((room) => !hotelPriceSchema.safeParse(room.price).success)) { setError('Check the reviewed rate for each room type.'); return }
    await onSave(hotel, status, parsed.data, note, hotel.breakfastPrice !== undefined ? pricesOnRequest ? 0 : Number(fields.get('breakfastPrice')) : undefined, hotel.dinnerPrice !== undefined ? pricesOnRequest ? 0 : Number(fields.get('dinnerPrice')) : undefined, roomRates, undefined, fields.get('hotColdAc') === 'yes', pricesOnRequest ? 0 : Number(fields.get('extraBedPrice')), hotel.pricesOnRequest === undefined && !pricesOnRequest ? undefined : pricesOnRequest)
  }
  return <article className="admin-review-record">
    <div className="admin-review-heading"><h2>{hotel.name}</h2><span className="enquiry-status">{hotelStatusLabels[hotel.status]}</span></div>
    <p className="hotel-identifier">{hotel.hotelId}</p><p>{listingRegion(hotel)} · {hotelLocationLabel(hotel)} · {hotelCategoryLabel(hotel.category)}</p>
    <MapLocationLink location={hotel} />
    <p>{hotel.contactName ? `Private contact: ${hotel.contactName} · ${hotel.phone}` : `Private phone: ${hotel.phone}`}</p><p>{hotel.description}</p>
    <div className="hotel-photo-grid">{hotel.photos.map((photo, index) => <a href={photo} key={photo} target="_blank" rel="noreferrer"><img src={photo} alt={`${hotel.name}, submitted photo ${index + 1}`} loading="lazy" /></a>)}</div>
    <p>Heating &amp; cooling: {heatingSystemsOf(hotel).join(', ') || 'None'}. Hot &amp; cold AC: {hotel.hotColdAc ? 'Yes' : 'No'}. Amenities: {hotel.amenities.join(', ') || 'None selected'}.</p>
    <p>{hotel.totalRooms > 0 && `${hotel.totalRooms} rooms. `}Room types: {hotel.roomTypes.join(', ')}. Check-in: {hotel.checkIn}; check-out: {hotel.checkOut}.</p>
    <h3>Public highlight points</h3><ul>{hotel.highlights.map((point) => <li key={point}>{point}</li>)}</ul>
    <p>Submitted rate: {hotel.submittedPrice > 0 ? `INR ${hotel.submittedPrice.toLocaleString('en-IN')}` : 'Price on request'} {hotelRoomRateBasis(selectedHotelRoom(hotel)?.roomType)}. {hotel.mealPlan}. Extra bed: {hotel.pricesOnRequest ? 'Ask for price' : hotel.extraBedPrice ? `INR ${hotel.extraBedPrice.toLocaleString('en-IN')} per room per night without meals` : 'not offered'}.</p>
    <p>Hotel rates remain private and guests receive a separate quote. Family room rates cover 4 people; other room rates cover 2 people. Reviewed breakfast and dinner are base charges for 2 people.</p>
    <form className="review-submission-form" onSubmit={submit}>
      <fieldset disabled={disabled} className="hotel-form-fields">
        <label>Hot &amp; cold AC<select aria-label="Hot & cold AC" name="hotColdAc" defaultValue={hotel.hotColdAc ? 'yes' : 'no'} required><option value="yes">Yes</option><option value="no">No</option></select></label>
        <label className="room-rate-on-request review-text-field"><input type="checkbox" checked={pricesOnRequest} onChange={(event) => setPricesOnRequest(event.target.checked)} /><span>Ask for price for all rooms, extra beds and meal add-ons</span></label>
        {!pricesOnRequest && <>
        {hotel.roomRates ? hotel.roomRates.map((room) => <NumberStepper key={room.roomType} label={`Reviewed ${room.roomType} rate (INR)`} name={`roomPrice_${roomRateFieldId(room.roomType)}`} min={0} defaultValue={room.price} step={100} currency />) : <NumberStepper label="Reviewed price (INR)" name="price" min={0} defaultValue={hotel.price} step={100} currency />}
        {hotel.breakfastPrice !== undefined && <><NumberStepper label="Reviewed breakfast (INR)" name="breakfastPrice" defaultValue={hotel.breakfastPrice} step={50} currency /><NumberStepper label="Reviewed dinner (INR)" name="dinnerPrice" defaultValue={hotel.dinnerPrice} step={50} currency /></>}
        <NumberStepper label="Reviewed extra bed (INR)" name="extraBedPrice" defaultValue={hotel.extraBedPrice ?? 0} step={100} currency />
        <small>Extra bed rate excludes meals. Each selected meal adds half its base two-person price for one extra guest per room/night.</small>
        </>}
        <label>Listing status<select value={status} onChange={(event) => setStatus(hotelStatusSchema.parse(event.target.value))}><option value="pending">Awaiting approval</option><option value="approved">Approve and publish</option><option value="rejected">Reject / remove from public listings</option></select></label>
        <label className="review-text-field">Note to hotel owner<textarea maxLength={1000} rows={2} value={note} onChange={(event) => setNote(event.target.value)} /></label>
        {error && <p className="enquiry-error" role="alert">{error}</p>}
        <button type="submit" className="button button-dark"><Check size={16} /> Save price and status</button>
      </fieldset>
    </form>
    <button type="button" className="button admin-record-delete" disabled={disabled} onClick={() => void onDelete(hotel)}><Trash2 size={16} /> Delete hotel registration</button>
  </article>
}

export function AdminHotelsPage() {
  const [listing, setListing] = useState<Awaited<ReturnType<typeof loadAdminHotels>> | null>(null)
  const [filters, setFilters] = useState<{ page: number; status: HotelStatus | 'all'; revision: number }>({ page: 1, status: 'pending', revision: 0 })
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [signedOut, setSignedOut] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const inFlight = useRef(false)
  useEffect(() => {
    const controller = new AbortController()
    loadAdminHotels(filters.page, filters.status, controller.signal).then((data) => { setListing(data); setSignedOut(false) }).catch((failure: unknown) => {
      if (controller.signal.aborted) return
      setListing(null)
      if (failure instanceof HotelError && failure.status === 401) setSignedOut(true)
      else setError(hotelErrorText(failure))
    }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [filters])
  function refresh(page = filters.page, status = filters.status) {
    setLoading(true); setError(''); setFilters((current) => ({ page, status, revision: current.revision + 1 }))
  }
  async function save(hotel: AdminHotel, status: HotelStatus, price: number, note: string, breakfast?: number, dinner?: number, roomRates?: HotelRoomRate[], coordinates?: MapCoordinates | null, hotColdAc?: boolean, extraBed?: number, pricesOnRequest?: boolean) {
    if (inFlight.current) return
    inFlight.current = true; setSaving(true); setError(''); setNotice('')
    try { await moderateHotel(hotel.id, hotel.version, status, price, note, breakfast, dinner, roomRates, coordinates, hotColdAc, extraBed, pricesOnRequest); setNotice('Hotel price and status saved.'); refresh() }
    catch (failure) {
      if (failure instanceof HotelError && failure.status === 401) { setSignedOut(true); setListing(null) }
      else setError(hotelErrorText(failure))
    } finally { setSaving(false); inFlight.current = false }
  }
  async function remove(hotel: AdminHotel) {
    if (inFlight.current || !window.confirm(`Permanently delete ${hotel.name}, its photos and linked reviews? This cannot be undone.`)) return
    inFlight.current = true; setSaving(true); setError(''); setNotice('')
    try {
      await deleteHotel(hotel.id, hotel.version)
      setNotice('Hotel registration permanently deleted.')
      refresh(listing?.hotels.length === 1 && filters.page > 1 ? filters.page - 1 : filters.page)
    } catch (failure) {
      if (failure instanceof HotelError && failure.status === 401) { setSignedOut(true); setListing(null) }
      else setError(hotelErrorText(failure))
    } finally { setSaving(false); inFlight.current = false }
  }
  return <section className="enquiry-access-page page-width">
    <Link className="text-link" to="/admin/panel"><ArrowLeft size={16} /> Owner dashboard</Link>
    <div className="enquiry-access-heading"><BackButton /><div><p className="eyebrow">AVELOF owner access</p><h1>Hotel registrations</h1></div></div>
    <AdminSectionNav current="Hotels" />
    {signedOut ? <p>Please <Link to="/admin/panel">sign in to the owner dashboard</Link> to manage hotels.</p> : <>
      <OwnerPushNotifications />
      <p>Check photo rights, property details and rate accuracy before approving. Category labels are not official star certifications. Phone numbers and contact names are never shown publicly.</p>
      <div className="admin-enquiry-toolbar"><strong>{listing?.total ?? 0} hotels</strong><label>Hotel status<select disabled={loading || saving} value={filters.status} onChange={(event) => refresh(1, event.target.value === 'all' ? 'all' : hotelStatusSchema.parse(event.target.value))}><option value="pending">Awaiting approval</option><option value="approved">Approved</option><option value="rejected">Rejected</option><option value="all">All hotels</option></select></label><button type="button" className="icon-button" aria-label="Refresh hotels" title="Refresh hotels" disabled={loading || saving} onClick={() => refresh()}><RefreshCw size={18} /></button></div>
      {loading && <p role="status">Loading hotels...</p>}
      {notice && <p role="status">{notice}</p>}
      {error && <p className="enquiry-error" role="alert">{error}</p>}
      <div className="admin-review-list">{listing?.hotels.map((hotel) => <AdminHotelRecord key={`${hotel.id}-${hotel.version}`} hotel={hotel} disabled={loading || saving} onSave={save} onDelete={remove} />)}</div>
      {!loading && !error && !listing?.total && <p>No hotels in this view.</p>}
      {listing && <div className="admin-enquiry-pagination"><span>Page {filters.page} · {listing.total} hotels</span><button className="button button-outline" disabled={loading || saving || filters.page === 1} onClick={() => refresh(filters.page - 1)}>Previous</button><button className="button button-outline" disabled={loading || saving || filters.page * 25 >= listing.total} onClick={() => refresh(filters.page + 1)}>Next</button></div>}
    </>}
  </section>
}
