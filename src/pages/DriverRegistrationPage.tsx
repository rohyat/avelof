import BackButton from '../components/BackButton'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { z } from 'zod'
import { Trash2 } from 'lucide-react'
import NumberStepper from '../components/NumberStepper'
import PartnerPhotos from '../components/PartnerPhotos'
import PartnerPhotoEditor from '../components/PartnerPhotoEditor'
import RegistrationReceipt from '../components/RegistrationReceipt'
import SubmissionProgress from '../components/SubmissionFeedback'
import RegistrationForm from '../components/RegistrationForm'
import PartnerRegistrationLayout from '../components/PartnerRegistrationLayout'
import OwnerPushNotifications from '../components/OwnerPushNotifications'
import { driverVehicleNumberPattern, driverVehicleOptions, normalizeDriverVehicleNumber } from '../data/driverRegistration'
import { driverLocationsByRegion, listingRegion, regionBasePath, regions } from '../data/regions'
import type { Region } from '../data/regions'
import { hotelStatusLabels } from '../data/hotelRegistration'
import { driverEditDetailsSchema, driverReceiptSchema, driverStatusResultSchema, driverSubmissionSchema } from '../services/driverSchema'
import type { AdminDriver, OwnerDriver } from '../services/driverSchema'
import { HotelError, hotelErrorText } from '../services/hotelService'
import { hotelStatusSchema } from '../services/hotelSchema'
import type { HotelStatus } from '../services/hotelSchema'
import { deleteDriver, editDriver, loadAdminDrivers, lookupDriver, moderateDriver, saveDriver } from '../services/driverService'

export default function DriverRegistrationPage() {
  return <PartnerRegistrationLayout kind="driver"><DriverForm /></PartnerRegistrationLayout>
}

function DriverForm({ editing, onCancel }: { editing?: { driver: OwnerDriver; accessCode: string }; onCancel?: () => void }) {
  const [region, setRegion] = useState<Region>(editing ? listingRegion(editing.driver) : 'Kashmir')
  const [district, setDistrict] = useState(editing?.driver.location ?? '')
  const [photos, setPhotos] = useState<Blob[]>([])
  const [processing, setProcessing] = useState(Boolean(editing))
  const [retainedPhotos, setRetainedPhotos] = useState<number[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [receipt, setReceipt] = useState<z.infer<typeof driverReceiptSchema> | null>(null)
  const pending = useRef({ id: crypto.randomUUID(), fingerprint: '' })
  const photoVersion = useRef(0)
  const inFlight = useRef(false)
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (inFlight.current || processing) return
    const fields = new FormData(event.currentTarget)
    const details = {
      fullName: fields.get('fullName'), phone: fields.get('phone'),
      age: Number(fields.get('age')), licenceNumber: fields.get('licenceNumber'), vehicleNumber: fields.get('vehicleNumber'),
      vehicleId: fields.get('vehicleId'), location: fields.get('location'), region,
      seats: Number(fields.get('seats')),
      publicationConsent: fields.has('publicationConsent'), website: fields.get('website') ?? '',
    }
    setError('')
    const fingerprint = JSON.stringify({ details, photos: photoVersion.current })
    if (pending.current.fingerprint && pending.current.fingerprint !== fingerprint) pending.current.id = crypto.randomUUID()
    pending.current.fingerprint = fingerprint
    const parsed = driverSubmissionSchema.safeParse({ ...details, id: editing?.driver.id ?? pending.current.id })
    if (!parsed.success) { setError(parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join(' ')); return }
    if (photos.length + (editing ? retainedPhotos.length : 0) !== 1) { setError('Keep or select one valid driver portrait photo.'); return }
    setBusy(true); inFlight.current = true
    try {
      if (editing) {
        const { id, ...editDetails } = parsed.data
        void id
        setReceipt(await editDriver({ identifier: editing.driver.driverId, accessCode: editing.accessCode, version: editing.driver.version }, driverEditDetailsSchema.parse(editDetails), editing.driver.id, photos[0], retainedPhotos))
      } else setReceipt(await saveDriver(parsed.data, photos[0]))
    } catch (failure) { setError(hotelErrorText(failure)) }
    finally { setBusy(false); inFlight.current = false }
  }
  return <>
    {receipt ? <RegistrationReceipt kind="Driver" reference={receipt.driverId} accessCode={receipt.accessCode}><h2>Your driver registration has been saved.</h2><p>{hotelStatusLabels[receipt.status]}. Not a confirmed listing or booking.</p><dl className="hotel-receipt"><dt>Driver ID</dt><dd>{receipt.driverId}</dd><dt>Status access code</dt><dd>{receipt.accessCode}</dd></dl><p>Your status code uses the first four letters of your name and the last four digits of your registered phone number. Save this code; it may have changed.</p>{editing ? <button type="button" className="button button-dark" onClick={onCancel}>Check driver status</button> : <Link to="/driver-status" className="button button-dark">Check driver status</Link>}</RegistrationReceipt> : <RegistrationForm className="review-submission-form" onSubmit={submit} aria-busy={busy}>
      <fieldset className="registration-fields" disabled={busy}>
        <section className="hotel-form-fields registration-section" aria-labelledby="driver-personal-title">
        <div className="registration-section-heading"><span>01</span><div><h2 id="driver-personal-title">Meet your driver</h2><p>Your details help our team review your registration.</p></div></div>
        <label>Full legal name<input name="fullName" maxLength={100} required autoComplete="name" defaultValue={editing?.driver.fullName} /></label>
        <NumberStepper label="Age (minimum 18)" name="age" min={18} max={100} defaultValue={editing?.driver.age} />
        <label>Phone number<input name="phone" type="tel" required maxLength={30} autoComplete="tel" defaultValue={editing?.driver.phone} /><small>One driver registration per Indian phone number; only a masked number is shown publicly.</small></label>
        <label>Driving licence number<input name="licenceNumber" maxLength={40} minLength={5} pattern={'[A-Za-z0-9 \\-]{5,40}'} title="Use 5-40 letters, numbers, spaces or hyphens." required defaultValue={editing?.driver.licenceNumber} /></label>
        </section>
        <section className="hotel-form-fields registration-section" aria-labelledby="driver-vehicle-title">
        <div className="registration-section-heading"><span>02</span><div><h2 id="driver-vehicle-title">Your vehicle</h2><p>Share your vehicle details and where you are based. No rate required.</p></div></div>
        <label>Vehicle registration number<input name="vehicleNumber" defaultValue={editing?.driver.vehicleNumber} maxLength={30} required placeholder="PB01B-3302" aria-describedby="vehicle-number-help" onBlur={(event) => { event.currentTarget.value = normalizeDriverVehicleNumber(event.currentTarget.value) }} /><small id="vehicle-number-help">Two letters, two digits, one to three letters, then four digits. Spaces and dashes are optional; PB 01 B 3302 is saved as PB01B-3302.</small></label>
        <label>Vehicle<select name="vehicleId" required defaultValue={editing?.driver.vehicleId}>{driverVehicleOptions.map((vehicle) => <option key={vehicle.id} value={vehicle.id}>{vehicle.label}</option>)}</select></label>
        <label>Region<select name="region" value={region} onChange={(event) => { const selected = regions.find((value) => value === event.target.value); if (selected) { setRegion(selected); setDistrict('') } }}>{regions.map((value) => <option key={value}>{value}</option>)}</select></label>
        <label>District<select name="location" required value={district} onChange={(event) => setDistrict(event.target.value)}><option value="" disabled>Select district</option>{driverLocationsByRegion[region].map((value) => <option key={value}>{value}</option>)}</select></label>
        <NumberStepper label="Passenger seats (excluding driver)" name="seats" min={1} max={60} defaultValue={editing?.driver.seats} />
        </section>
        <section className="hotel-form-fields registration-section" aria-labelledby="driver-portrait-title">
        <div className="registration-section-heading"><span>03</span><div><h2 id="driver-portrait-title">Portrait & final check</h2><p>A friendly face for your approved driver profile.</p></div></div>
        {editing ? <PartnerPhotoEditor kind="driver" id={editing.driver.id} accessCode={editing.accessCode} version={editing.driver.version} onChange={(next, retained, blocked) => { photoVersion.current++; setPhotos(next); setRetainedPhotos(retained); setProcessing(blocked) }} /> : <PartnerPhotos onChange={(next, loading) => { photoVersion.current++; setPhotos(next); setProcessing(loading) }} />}
        <label className="enquiry-honeypot" aria-hidden="true">Website<input name="website" tabIndex={-1} autoComplete="off" /></label>
        <label className="review-consent"><input name="publicationConsent" type="checkbox" required /><span>I consent to publishing my full name, masked phone number, masked driving-licence number, driver portrait, vehicle registration, vehicle, base location and passenger seats after AVELOF approval. My age, full phone number and full driving-licence number stay private.</span></label>
        {error && <p className="enquiry-error review-text-field" role="alert">{error}</p>}
        <button type="submit" className="button button-dark" disabled={processing || (!editing && !photos.length)}>{busy ? 'Saving...' : processing ? editing ? 'Photos not ready' : 'Preparing photos...' : editing ? 'Save changes for approval' : 'Submit driver for approval'}</button>
        {editing && <button type="button" className="button button-outline" onClick={onCancel}>Cancel editing</button>}
        <p className="registration-submit-note">{editing ? 'Saving hides an approved listing immediately until AVELOF approves it again.' : 'Your name, portrait, vehicle details and registration appear only after approval.'}</p>
        </section>
      </fieldset>
    </RegistrationForm>}
    {busy && <SubmissionProgress title="Saving your driver registration">Uploading your portrait and saving your driver details. Please keep this page open until you see your receipt.</SubmissionProgress>}
  </>
}

export function DriverStatusPage() {
  const [driver, setDriver] = useState<z.infer<typeof driverStatusResultSchema> | null>(null)
  const [accessCode, setAccessCode] = useState('')
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const fields = new FormData(event.currentTarget)
    setBusy(true); setError(''); setDriver(null); setAccessCode('')
    const code = String(fields.get('accessCode')).trim().toUpperCase()
    try { setDriver(await lookupDriver(String(fields.get('identifier')), code)); setAccessCode(code) }
    catch (failure) { setError(hotelErrorText(failure)) } finally { setBusy(false) }
  }
  if (editing && driver) return <PartnerRegistrationLayout kind="driver" editing><DriverForm editing={{ driver, accessCode }} onCancel={() => { setEditing(false); setDriver(null); setAccessCode('') }} /></PartnerRegistrationLayout>
  return <section className="enquiry-access-page page-width"><div className="page-back-line"><BackButton /><Link to="/partners">Partner with AVELOF</Link></div><h1>Edit your driver details</h1><p>Enter your driver ID or registered phone and the status access code received after submission to check your status and edit your details.</p>
    <form className="review-submission-form" onSubmit={submit}><label>Driver ID or phone number<input name="identifier" maxLength={80} required autoComplete="off" /></label><label>Status access code<input name="accessCode" minLength={5} maxLength={12} required autoComplete="off" /></label><button className="button button-dark" disabled={busy}>Check status</button></form>
    {error && <p className="enquiry-error" role="alert">{error}</p>}
    {driver && <section className="admin-review-record hotel-owner-status"><h2>{driver.fullName}</h2><p>{driver.vehicleName} · {driver.location} · {driver.seats} seats</p><p className="hotel-identifier">{driver.driverId}</p><p role="status">{hotelStatusLabels[driver.status]}</p>{driver.status === 'approved' ? <Link to={`${regionBasePath(listingRegion(driver))}/drivers`}>View driver listing</Link> : <p>Not publicly listed.</p>}<p>Saving changes hides your listing until it is approved again.</p><button type="button" className="button button-dark" onClick={() => setEditing(true)}>Edit registration</button></section>}
  </section>
}
function DriverRecord({ driver, disabled, save, remove }: { driver: AdminDriver; disabled: boolean; save: (driver: AdminDriver, status: HotelStatus, note: string, vehicleNumber: string) => Promise<void>; remove: (driver: AdminDriver) => Promise<void> }) {
  const [status, setStatus] = useState<HotelStatus>(driver.status)
  async function submit(event: FormEvent<HTMLFormElement>) { event.preventDefault(); const fields = new FormData(event.currentTarget); await save(driver, status, String(fields.get('ownerNote')), String(fields.get('vehicleNumber'))) }
  return <article className="admin-review-record"><h2>{driver.fullName} · {driver.vehicleName}</h2><p className="hotel-identifier">{driver.driverId} · {hotelStatusLabels[driver.status]}</p><p>Private: age {driver.age}, phone {driver.phone}, licence {driver.licenceNumber}, vehicle registration {driver.vehicleNumber}</p><p>Public listing: {driver.fullName} · {driver.maskedPhone} · {listingRegion(driver)} · {driver.location} · {driver.seats} passenger seats</p><div className="hotel-photo-grid"><a href={driver.photo} target="_blank" rel="noreferrer"><img src={driver.photo} alt={`Portrait of ${driver.fullName}`} /></a></div>
    <form onSubmit={submit} className="review-submission-form"><fieldset className="hotel-form-fields" disabled={disabled}>
      <label>Vehicle registration number<input name="vehicleNumber" required defaultValue={driver.vehicleNumber} pattern={driverVehicleNumberPattern.source} placeholder="PB01B-3302" title="Use two letters, two digits, one to three letters, a hyphen and four digits, for example PB01B-3302 or DL01ABC-1234." onBlur={(event) => { event.currentTarget.value = normalizeDriverVehicleNumber(event.currentTarget.value) }} /></label>
      <label>Driver listing status<select value={status} onChange={(event) => setStatus(hotelStatusSchema.parse(event.target.value))}><option value="pending">Awaiting approval</option><option value="approved">Approve and publish</option><option value="rejected">Reject / hide</option></select></label>
      <label className="review-text-field">Note to driver<textarea name="ownerNote" maxLength={1000} defaultValue={driver.ownerNote} /></label><button className="button button-dark">Save driver status</button>
    </fieldset></form>
    <button type="button" className="button admin-record-delete" disabled={disabled} onClick={() => void remove(driver)}><Trash2 size={16} /> Delete driver registration</button>
  </article>
}
export function AdminDriversPage() {
  const [listing, setListing] = useState<Awaited<ReturnType<typeof loadAdminDrivers>> | null>(null)
  const [filters, setFilters] = useState<{ page: number; status: HotelStatus | 'all'; revision: number }>({ page: 1, status: 'pending', revision: 0 })
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [signedOut, setSignedOut] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const inFlight = useRef(false)
  function refresh(page = filters.page, status = filters.status) { setError(''); setLoading(true); setFilters((current) => ({ page, status, revision: current.revision + 1 })) }
  useEffect(() => {
    const controller = new AbortController()
    loadAdminDrivers(filters.page, filters.status, controller.signal).then((data) => { setListing(data); setSignedOut(false) }).catch((failure: unknown) => { if (!controller.signal.aborted) { setListing(null); if (failure instanceof HotelError && failure.status === 401) setSignedOut(true); else setError(hotelErrorText(failure)) } }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [filters])
  async function save(driver: AdminDriver, status: HotelStatus, note: string, vehicleNumber: string) {
    if (inFlight.current) return
    inFlight.current = true; setSaving(true); setError('')
    try { await moderateDriver(driver.id, driver.version, status, note, vehicleNumber); setNotice('Driver vehicle registration and status saved.'); refresh() }
    catch (failure) { if (failure instanceof HotelError && failure.status === 401) { setSignedOut(true); setListing(null) } else setError(hotelErrorText(failure)) }
    finally { setSaving(false); inFlight.current = false }
  }
  async function remove(driver: AdminDriver) {
    if (inFlight.current || !window.confirm(`Permanently delete ${driver.fullName}, the driver photo and linked reviews? This cannot be undone.`)) return
    inFlight.current = true; setSaving(true); setError(''); setNotice('')
    try {
      await deleteDriver(driver.id, driver.version)
      setNotice('Driver registration permanently deleted.')
      refresh(listing?.drivers.length === 1 && filters.page > 1 ? filters.page - 1 : filters.page)
    } catch (failure) {
      if (failure instanceof HotelError && failure.status === 401) { setSignedOut(true); setListing(null) }
      else setError(hotelErrorText(failure))
    } finally { setSaving(false); inFlight.current = false }
  }
  return <section className="enquiry-access-page page-width"><div className="page-back-line"><BackButton /><h1>Driver registrations</h1></div>
    {signedOut ? <p><Link to="/admin/panel">Sign in to the owner dashboard</Link> to manage drivers.</p> : <>
      <nav className="admin-section-nav" aria-label="Owner sections"><Link to="/admin/panel">Enquiries</Link><Link to="/admin/panel/reviews">Reviews</Link><Link to="/admin/panel/hotels">Hotels</Link><span aria-current="page">Drivers</span><Link to="/admin/panel/businesses">Businesses</Link><Link to="/admin/panel/itineraries">Itineraries</Link><Link to="/admin/panel/guests">Guests</Link><Link to="/admin/panel/payments">Payments</Link></nav><OwnerPushNotifications />
      <p>Verify driver identity, licence validity, commercial eligibility, vehicle permits, insurance and photos before approval. No driver rate is required. Full phone and driving-licence numbers remain private.</p>
      <div className="admin-enquiry-toolbar"><label>Driver status<select disabled={loading || saving} value={filters.status} onChange={(event) => refresh(1, event.target.value === 'all' ? 'all' : hotelStatusSchema.parse(event.target.value))}><option value="pending">Awaiting approval</option><option value="approved">Approved</option><option value="rejected">Rejected</option><option value="all">All</option></select></label><button className="button button-outline" disabled={loading || saving} onClick={() => refresh()}>Refresh drivers</button></div>
      {loading && <p role="status">Loading drivers...</p>}{error && <p role="alert" className="enquiry-error">{error}</p>}{notice && <p role="status">{notice}</p>}
      <div className="admin-review-list">{listing?.drivers.map((driver) => <DriverRecord key={`${driver.id}-${driver.version}`} driver={driver} disabled={loading || saving} save={save} remove={remove} />)}</div>
      {!loading && !error && !listing?.total && <p>No drivers in this view.</p>}
      {listing && <div className="admin-enquiry-pagination"><span>Page {filters.page} · {listing.total} drivers</span><button disabled={loading || saving || filters.page === 1} onClick={() => refresh(filters.page - 1)}>Previous</button><button disabled={loading || saving || filters.page * 25 >= listing.total} onClick={() => refresh(filters.page + 1)}>Next</button></div>}
    </>}
  </section>
}
