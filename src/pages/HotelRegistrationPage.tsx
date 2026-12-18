import BackButton from '../components/BackButton'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, ArrowRight, Check, FileImage, Handshake, Heart, RefreshCw, Sparkles, Trash2 } from 'lucide-react'
import SubmissionProgress from '../components/SubmissionFeedback'
import PartnerPhotoEditor from '../components/PartnerPhotoEditor'
import UploadedPhoto from '../components/UploadedPhoto'
import { amenitiesFor, categoriesFor, highlightOptionsFor, hotelAreaOptions, hotelCategoryOptionLabel, hotelLocationLabel, propertyTypeOf, propertyTypes, roomTypesFor } from '../data/hotelRegistration'
import type { PropertyType } from '../data/hotelRegistration'
import RegistrationReceipt from '../components/RegistrationReceipt'
import RegistrationForm from '../components/RegistrationForm'
import PartnerRegistrationLayout from '../components/PartnerRegistrationLayout'
import HotelFeature from '../components/HotelFeature'
import OwnerPushNotifications from '../components/OwnerPushNotifications'
import NumberStepper from '../components/NumberStepper'
import { heatingOptions, hotelCategoryLabel, hotelMealPlans, hotelPhotoCount, hotelRoomRateBasis, hotelStatusLabels, roomDetailsOnRequest } from '../data/hotelRegistration'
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
  const [pricesOnRequest, setPricesOnRequest] = useState(editing?.pricesOnRequest ?? false)
  const [availableRooms, setAvailableRooms] = useState<string[]>(() => editing?.roomRates?.map((room) => room.roomType) ?? [])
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
  const baseDalLakeRoomTypes = roomTypesFor(area === 'custom' ? customArea.trim() : area)
  const roomTypes = editing?.roomRates?.some((room) => room.roomType === 'Standard') ? ['Standard', ...baseDalLakeRoomTypes] as const : baseDalLakeRoomTypes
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
    let roomRates: HotelRoomRate[] = legacyRooms ? [] : roomTypes.flatMap((roomType) => {
      const rateText = String(fields.get(`roomPrice_${roomRateFieldId(roomType)}`) ?? '').trim()
      const price = pricesOnRequest ? 0 : rateText ? Number(rateText) : 0
      if (!availableRooms.includes(roomType)) return []
      const count = editing?.roomRates?.find((room) => room.roomType === roomType)?.count
      return [{ roomType, ...(count === undefined ? {} : { count }), price }]
    })
    if (!legacyRooms && (fields.get('roomDetailsOnRequest') === 'yes' || pricesOnRequest && !roomRates.length) && !roomRates.some((room) => room.roomType === roomDetailsOnRequest)) roomRates.push({ roomType: roomDetailsOnRequest, price: 0 })
    if (!legacyRooms && !roomRates.length) { setError('Select a room type or choose Room types to be confirmed.'); return }
    const pricedRoomRates = roomRates.filter(({ price }) => price > 0)
    const details = {
      name: fields.get('name'), contactName: fields.get('contactName'), phone: fields.get('phone'),
      propertyType, category: fields.get('category'), location: destination, region,
      exactLocation: area === 'custom' ? customArea.trim() : area || undefined,
      ...locationFields(coordinates),
      description: editing ? fields.get('description') : `${String(fields.get('category'))} ${houseboat ? `on ${area} in ` : 'accommodation in '}${destination}.`,
      price: legacyRooms ? pricesOnRequest ? 0 : Number(fields.get('legacyPrice')) : pricedRoomRates.length ? Math.min(...pricedRoomRates.map(({ price }) => price)) : 0,
      ...(pricesOnRequest ? { pricesOnRequest: true } : {}),
      ...(!legacyRooms ? { roomRates } : {}),
      mealPlan: legacyRooms && editing?.breakfastPrice === undefined ? fields.get('mealPlan') : 'Room only',
      ...(!editing || editing.breakfastPrice !== undefined ? { breakfastPrice: pricesOnRequest ? 0 : Number(fields.get('breakfastPrice')), dinnerPrice: pricesOnRequest ? 0 : Number(fields.get('dinnerPrice')) } : {}),
      extraBedPrice: pricesOnRequest ? 0 : Number(fields.get('extraBedPrice')),
      heating: fields.get('heating'), hotColdAc: fields.get('hotColdAc') === 'yes', amenities: fields.getAll('amenities'),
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
        <div className="registration-section-heading"><span>01</span><div><h2 id="hotel-property-title">Property & contact</h2><p>A few essentials about your {noun} and how we can reach you.</p></div></div>
        <fieldset className="hotel-amenities property-type-choice review-text-field"><legend>Property type</legend>{propertyTypes.map((type) => <label key={type}><input type="radio" name="propertyType" value={type} checked={propertyType === type} disabled={Boolean(editing)} onChange={() => choosePropertyType(type)} /><span>{type}</span></label>)}{houseboat && <small className="review-text-field">Houseboats are listed in Srinagar on Dal Lake, Nigeen Lake or the Jhelum River.</small>}</fieldset>
        {editing && <p className="privacy-note review-text-field">Editing {editing.hotelId}. Saving hides this listing until AVELOF approves it again. If you change the hotel name or phone, keep the updated access code shown after saving.</p>}
        <label>{Noun} name<input name="name" maxLength={120} required defaultValue={editing?.name} /></label>
        <label>Contact person's name (private)<input name="contactName" maxLength={80} autoComplete="name" required defaultValue={editing?.contactName} /></label>
        <label>Phone number (private)<input name="phone" type="tel" autoComplete="tel" maxLength={30} required placeholder="10-digit Indian phone number" defaultValue={editing?.phone} /><small>One {noun} per phone number. You can use this number for private status lookup.</small></label>
        <label>Region<select name="region" value={region} disabled={houseboat} onChange={(event) => { const selected = regions.find((value) => value === event.target.value); if (selected) { setRegion(selected); setDestination(''); setArea(''); setCustomArea('') } }}>{regions.map((value) => <option key={value}>{value}</option>)}</select></label>
        <label>Location<select name="location" required value={destination} disabled={houseboat} onChange={(event) => { setDestination(event.target.value); setArea(''); setCustomArea('') }}><option value="" disabled>Select location</option>{(houseboat ? ['Srinagar'] : hotelLocationsByRegion[region]).map((location) => <option key={location}>{location}</option>)}</select></label>
        <label>{houseboat ? 'Lake or river' : 'Exact area'}<select aria-label={houseboat ? 'Lake or river' : 'Exact area'} aria-describedby="hotel-area-help" name="areaChoice" required={!editing || Boolean(editing.exactLocation)} disabled={!destination} value={area} onChange={(event) => { setArea(event.target.value); setCustomArea('') }}><option value="" disabled>Select exact area</option>{hotelAreaOptions(destination, propertyType).map((value) => <option key={value}>{value}</option>)}{!houseboat && <option value="custom">Specify location</option>}</select><small id="hotel-area-help">Shown publicly to help guests understand where your {noun} is situated.</small></label>
        {area === 'custom' && <label>Specify exact location<input name="customArea" required maxLength={120} value={customArea} onChange={(event) => setCustomArea(event.target.value)} placeholder="Enter the area or nearby landmark" /></label>}
        <label>{houseboat ? 'Houseboat category' : 'AVELOF category'}<select key={propertyType} name="category" required defaultValue={editing?.category ?? ''}><option value="" disabled>{houseboat ? 'Select category' : 'Select category'}</option>{categoriesFor(propertyType, editing?.category).map((category) => <option key={category} value={category}>{hotelCategoryOptionLabel(category, editing?.category)}</option>)}</select><small>{houseboat ? 'Choose the category that best describes your houseboat. These are AVELOF categories, not official grades.' : 'Our accommodation categories are not official star certifications.'}</small></label>
        {editing && <label className="review-text-field">{Noun} description<textarea name="description" required minLength={20} maxLength={1600} defaultValue={editing.description} /></label>}
        </section>
        <section className="hotel-form-fields registration-section" aria-labelledby="hotel-rooms-title">
        <div className="registration-section-heading"><span>02</span><div><h2 id="hotel-rooms-title">Rooms & rates</h2><p>Tell us what you offer. Meals are optional add-ons.</p></div></div>
        <label className="room-rate-on-request review-text-field"><input type="checkbox" checked={pricesOnRequest} onChange={(event) => setPricesOnRequest(event.target.checked)} /><span>Ask for price for all rooms, extra beds and meal add-ons</span></label>
        <div className="privacy-note review-text-field hotel-partnership-note">
          <strong>AVELOF</strong>
          <p>Born in Kashmir, welcoming partners across Jammu, Kashmir and Ladakh</p>
          <strong>Let's grow together</strong>
          <ul>
            <li><Heart size={16} aria-hidden="true" /><span>AVELOF is a new local Kashmiri brand, created to help local businesses reach more travellers.</span></li>
            <li><Sparkles size={16} aria-hidden="true" /><span>Enter only your B2B rates offered to travel agents. These are the rates you expect to receive, subject to review and agreement. Guests will see different prices after AVELOF adds its commission and applies any guest discount.</span></li>
            <li><Handshake size={16} aria-hidden="true" /><span>Together, we can grow our local brand and help your {noun} reach more guests as we prepare for our launch.</span></li>
          </ul>
        </div>
        {legacyRooms ? <><label className="review-text-field">Room types (one per line)<textarea name="legacyRoomTypes" required defaultValue={editing?.roomTypes.join('\n')} /></label><input type="hidden" name="totalRooms" value={editing?.totalRooms ?? 0} /><NumberStepper label="Nightly rate (INR)" name="legacyPrice" min={0} required={false} disabled={pricesOnRequest} defaultValue={editing?.price ?? ''} currency />{editing?.breakfastPrice === undefined && <label>Meal plan<select name="mealPlan" defaultValue={editing?.mealPlan}>{hotelMealPlans.map((plan) => <option key={plan}>{plan}</option>)}</select></label>}</> : <fieldset className="hotel-amenities hotel-room-types review-text-field"><legend>{houseboat ? 'Bedroom types & nightly rates' : 'Room types & nightly rates'}</legend><p className="review-text-field">Select the room types you offer. {pricesOnRequest ? 'Guests will be asked to enquire about all prices.' : 'Enter your B2B travel-agent rates where known.'}</p>{roomTypes.map((roomType) => {
          const currentRate = editing?.roomRates?.find((room) => room.roomType === roomType)
          return <div className="registration-room-rate" key={roomType}>
            <label>{roomType} room<select aria-label={`${roomType} room availability`} value={availableRooms.includes(roomType) ? 'yes' : ''} onChange={(event) => setAvailableRooms((current) => event.target.value === 'yes' ? [...new Set([...current, roomType])] : current.filter((room) => room !== roomType))}><option value="">Not selected</option><option value="yes">Available</option></select></label>
            <NumberStepper label={`${roomType} rate (INR)`} name={`roomPrice_${roomRateFieldId(roomType)}`} min={0} required={false} disabled={pricesOnRequest} defaultValue={currentRate?.price ? currentRate.price : ''} step={100} currency onChange={(value) => { if (value) setAvailableRooms((current) => [...new Set([...current, roomType])]) }} />
          </div>
        })}<label className="review-text-field">Other room details<select name="roomDetailsOnRequest" defaultValue={editing?.roomRates?.some((room) => room.roomType === roomDetailsOnRequest) ? 'yes' : ''}><option value="">Not included</option><option value="yes">Room types to be confirmed</option></select></label><small className="review-text-field">Unselected types are not listed. Guests can ask about rates and discuss available options; all prices and availability are confirmed before booking.</small></fieldset>}
        {(!editing || editing.breakfastPrice !== undefined) && <><NumberStepper label="Breakfast add-on (INR)" name="breakfastPrice" disabled={pricesOnRequest} defaultValue={editing?.breakfastPrice ?? 0} step={50} currency />
        <NumberStepper label="Dinner add-on (INR)" name="dinnerPrice" disabled={pricesOnRequest} defaultValue={editing?.dinnerPrice ?? 0} step={50} currency /></>}
        <div className="registration-extra-bed"><NumberStepper label="Extra bed charge (INR)" name="extraBedPrice" disabled={pricesOnRequest} defaultValue={editing?.extraBedPrice ?? 0} step={100} currency /><small>Enter the charge without meals. If guests select breakfast or dinner, the extra guest's meals are added separately. Enter 0 if not offered.</small></div>
        {pricesOnRequest && <p className="review-text-field">Room rates, extra beds, breakfast and dinner: Ask for price.</p>}
        {!pricesOnRequest && <p className="privacy-note review-text-field">Rates are per room per night: Family rooms cover 4 people; other room types cover 2 people. Enter the base breakfast and dinner add-ons for 2 people; Family rooms automatically use twice each meal charge for 4 people. AVELOF may edit these prices before approval. Customer regular room rates are the reviewed rates plus 50%, before the current hotel discount.</p>}
        </section>
        <section className="hotel-form-fields registration-section" aria-labelledby="hotel-facilities-title">
        <div className="registration-section-heading"><span>03</span><div><h2 id="hotel-facilities-title">The stay experience</h2><p>The comforts and little details guests can look forward to.</p></div></div>
        <label>Heating system<select name="heating" defaultValue={editing?.heating ?? ''} required><option value="" disabled>Select heating system</option>{heatingOptions.map((option) => <option key={option}>{option}</option>)}</select></label>
        <label>Hot &amp; cold AC<select aria-label="Hot & cold AC" name="hotColdAc" defaultValue={editing ? (editing.hotColdAc ?? editing.heating === 'Hot & cold AC') ? 'yes' : 'no' : ''} required><option value="" disabled>Select Yes or No</option><option value="yes">Yes</option><option value="no">No</option></select></label>
        <label>Check-in time<input name="checkIn" type="time" required defaultValue={editing?.checkIn ?? '14:00'} /></label>
        <label>Check-out time<input name="checkOut" type="time" required defaultValue={editing?.checkOut ?? '11:00'} /></label>
        <fieldset className="hotel-amenities hotel-amenity-options review-text-field"><legend>Amenities available</legend>{editing?.amenities.filter((amenity) => !amenitiesFor(propertyType).includes(amenity)).map((amenity) => <input key={amenity} type="hidden" name="amenities" value={amenity} />)}{amenitiesFor(propertyType).map((amenity) => <label key={amenity}><input type="checkbox" name="amenities" value={amenity} defaultChecked={editing?.amenities.includes(amenity)} /><HotelFeature label={amenity} /></label>)}<small className="review-text-field">Select only facilities you provide. Confirm any room-type restrictions or extra charges with AVELOF before approval.</small></fieldset>
        <fieldset className="hotel-amenities hotel-highlights review-text-field"><legend>Major highlights</legend>{highlights.map((highlight) => <label key={highlight}><input type="checkbox" name="highlights" value={highlight} defaultChecked={editing?.highlights.includes(highlight)} /><HotelFeature label={highlight} /></label>)}<small className="review-text-field">Select up to 8 points that apply. Selected highlights appear in your approved listing.</small></fieldset>
        </section>
        <section className="hotel-form-fields registration-section" aria-labelledby="hotel-photos-title">
        <div className="registration-section-heading"><span>04</span><div><h2 id="hotel-photos-title">Photos & final check</h2><p>Give travellers a feel for your property, then send it for review.</p></div></div>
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
        <label className="review-consent"><input name="publicationConsent" type="checkbox" required /><span>I am authorised to register this property and publish these photos. I consent to publication of approved {noun} details, photos and any supplied room rates{coordinates ? ', as well as the existing map pin' : ''}. My contact name and phone stay private. I will not upload guest faces, identity documents or payment information.</span></label>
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
      <p>Heating: {hotel.heating}. Hot &amp; cold AC: {hotel.hotColdAc ? 'Yes' : 'No'}. Amenities: {hotel.amenities.join(', ') || 'None selected'}.</p>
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
    <p>Private contact: {hotel.contactName} · {hotel.phone}</p><p>{hotel.description}</p>
    <div className="hotel-photo-grid">{hotel.photos.map((photo, index) => <a href={photo} key={photo} target="_blank" rel="noreferrer"><img src={photo} alt={`${hotel.name}, submitted photo ${index + 1}`} loading="lazy" /></a>)}</div>
    <p>Heating: {hotel.heating}. Hot &amp; cold AC: {hotel.hotColdAc ? 'Yes' : 'No'}. Amenities: {hotel.amenities.join(', ') || 'None selected'}.</p>
    <p>{hotel.totalRooms > 0 && `${hotel.totalRooms} rooms. `}Room types: {hotel.roomTypes.join(', ')}. Check-in: {hotel.checkIn}; check-out: {hotel.checkOut}.</p>
    <h3>Public highlight points</h3><ul>{hotel.highlights.map((point) => <li key={point}>{point}</li>)}</ul>
    <p>Submitted rate: {hotel.submittedPrice > 0 ? `INR ${hotel.submittedPrice.toLocaleString('en-IN')}` : 'Price on request'} {hotelRoomRateBasis(selectedHotelRoom(hotel)?.roomType)}. {hotel.mealPlan}. Extra bed: {hotel.pricesOnRequest ? 'Ask for price' : hotel.extraBedPrice ? `INR ${hotel.extraBedPrice.toLocaleString('en-IN')} per room per night without meals` : 'not offered'}.</p>
    <p>Customer regular room rates are the reviewed rates plus 50%, before the current hotel discount. Family room rates cover 4 people; other room rates cover 2 people. Reviewed breakfast and dinner are base charges for 2 people; Family rooms use twice each charge.</p>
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
    {signedOut ? <p>Please <Link to="/admin/panel">sign in to the owner dashboard</Link> to manage hotels.</p> : <>
      <nav className="admin-section-nav" aria-label="Owner sections"><Link to="/admin/panel">Enquiries</Link><Link to="/admin/panel/reviews">Reviews</Link><span aria-current="page">Hotels</span><Link to="/admin/panel/drivers">Drivers</Link><Link to="/admin/panel/businesses">Businesses</Link><Link to="/admin/panel/itineraries">Itineraries</Link><Link to="/admin/panel/guests">Guests</Link><Link to="/admin/panel/payments">Payments</Link></nav>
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
