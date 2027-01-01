import BackButton from '../components/BackButton'
import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowLeft, Check, ChevronDown, ChevronLeft, ChevronRight, ClipboardList, LockKeyhole, LogOut, RefreshCw, Save, Search, Trash2 } from 'lucide-react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { deleteAdminEnquiry, EnquiryAccessError, loadAdminEnquiries, lookupBookingSummaries, signInAdmin, signOutAdmin, updateBookingStatus } from '../services/enquiryAccessService'
import { indianPhoneNumber } from '../services/phoneNumbers'
import { requestedBooking } from '../services/bookingDetails'
import OwnerPushNotifications from '../components/OwnerPushNotifications'
import AdminSectionNav from '../components/AdminSectionNav'
import AdminPricing from '../components/AdminPricing'
import type { BookingStatus, BookingSummary, EnquirySummary } from '../types'

const typeLabels = { package: 'Tour package', hotel: 'Hotel', car: 'Cab', contact: 'General' }
const packageLabels: Record<string, string> = { DLX: 'Comfort package', CLS: 'Classic package', PRM: 'Premium package', CSTM: 'Customized package' }
const statusLabels = { received: 'Booked (request)', booked: 'Confirmed', running: 'Running', completed: 'Completed' }
const statusSteps: BookingStatus[] = ['received', 'booked', 'running', 'completed']
const statusMessages = {
  received: 'Your booking request is recorded. AVELOF has not yet confirmed availability.',
  booked: 'Your booking has been marked Confirmed by AVELOF.',
  running: 'Your journey is in progress.',
  completed: 'Your journey has been marked Completed by AVELOF.',
}

function receivedDate(value: string) {
  return new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
}

function errorText(error: unknown) {
  return error instanceof EnquiryAccessError ? error.message : 'Could not load enquiries. Please try again.'
}

function requestedDate(value: string | null) {
  if (!value) return 'Not provided'
  const date = new Date(`${value}T00:00:00Z`)
  return Number.isFinite(date.getTime()) ? new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'UTC' }).format(date) : value
}

function EnquiryDetails({ enquiry }: { enquiry: EnquirySummary }) {
  const [quote, setQuote] = useState('')
  const requested = requestedBooking(enquiry.kind, enquiry.fields)
  const phone = indianPhoneNumber(enquiry.fields.phoneNumber ?? '')
  const quoteValid = /^[1-9]\d{0,6}$/.test(quote)
  const quoteMessage = `Hello, regarding hotel enquiry ${enquiry.reference}, our proposed total is ₹${Number(quote).toLocaleString('en-IN')}, including taxes. Please contact us to discuss availability and details. This is not a booking confirmation.`
  const fieldLabels: Record<string, string> = { desiredBudget: 'Desired total budget (₹)', lowestOnlinePrice: 'Lowest online total (₹)', extraBedRooms: 'Extra beds requested for' }
  return <div className="enquiry-summary">
    <div className="enquiry-summary-meta"><strong>{enquiry.reference}</strong><span className={`enquiry-status status-${enquiry.status}`}>{statusLabels[enquiry.status]}</span></div>
    <p className="privacy-note">{typeLabels[enquiry.kind]} request submitted {receivedDate(enquiry.createdAt)}. {enquiry.status === 'received' ? 'This is not a confirmed booking.' : 'Booking status managed by AVELOF.'}</p>
    <section className="admin-trip-overview" aria-label="Requested booking details">
      <h3>{requested.type}</h3>
      <dl><div><dt>{enquiry.kind === 'hotel' ? 'Hotel' : enquiry.kind === 'car' ? 'Cab' : 'Package'}</dt><dd>{requested.name}</dd></div><div><dt>{requested.startLabel}</dt><dd>{requestedDate(requested.startDate)}</dd></div><div><dt>{requested.endLabel}</dt><dd>{requestedDate(requested.endDate)}</dd></div></dl>
    </section>
    <dl className="enquiry-detail-list">{Object.entries(enquiry.fields).filter(([, value]) => value.trim()).map(([label, value]) => <div key={label} className={value.includes('\n') || value.length > 150 ? 'enquiry-detail-wide' : ''}><dt>{fieldLabels[label] ?? label.replaceAll(/([A-Z])/g, ' $1').replace(/^./, (letter) => letter.toUpperCase())}</dt><dd>{label === 'extraBedRooms' ? value.split(',').map((room) => `Room ${room}`).join(', ') : value}</dd></div>)}</dl>
    {enquiry.kind === 'hotel' && phone && <section className="admin-trip-overview"><h3>Send a hotel quote</h3><label>Total quote including taxes (₹)<input type="number" min="1" max="9999999" step="1" value={quote} onChange={(event) => setQuote(event.target.value)} /></label><p className="privacy-note">WhatsApp opens with a draft. Review and send it yourself; the quote is not saved here.</p>{quoteValid && <a className="button button-outline" href={`https://wa.me/91${phone}?text=${encodeURIComponent(quoteMessage)}`} target="_blank" rel="noreferrer">Open WhatsApp with quote</a>}</section>}
  </div>
}

function BookingOverview({ booking }: { booking: BookingSummary }) {
  const activeStep = statusSteps.indexOf(booking.status)
  const packageLabel = booking.kind === 'package' ? packageLabels[booking.reference.split('_')[1]] : undefined
  const requested = booking.bookingDetails
  return <section className="booking-overview" aria-label="Booking summary">
    <div className="booking-overview-heading"><div><p className="eyebrow">{packageLabel ?? `${typeLabels[booking.kind]} enquiry`}</p><h2>{booking.reference}</h2></div><span className={`enquiry-status status-${booking.status}`}>{statusLabels[booking.status]}</span></div>
    <section className="customer-trip-overview" aria-label="Requested booking details">
      <h3>{requested.type}</h3>
      <dl><div className="customer-trip-selection"><dt>{booking.kind === 'hotel' ? 'Hotel name' : booking.kind === 'car' ? 'Cab name' : 'Package name'}</dt><dd>{requested.name}</dd></div><div><dt>{requested.startLabel}</dt><dd>{requestedDate(requested.startDate)}</dd></div><div><dt>{requested.endLabel}</dt><dd>{requestedDate(requested.endDate)}</dd></div></dl>
    </section>
    <ol className="booking-progress" aria-label="Booking progress">{statusSteps.map((status, index) => <li key={status} className={index < activeStep ? 'is-complete' : index === activeStep ? 'is-current' : ''} aria-current={index === activeStep ? 'step' : undefined}><span className="booking-step-mark">{index < activeStep ? <Check size={16} /> : index + 1}</span><span>{status === 'received' ? 'Booked' : statusLabels[status]}</span></li>)}</ol>
    <p className="booking-status-message">{statusMessages[booking.status]}</p>
    <dl className="booking-masked-identity"><div><dt>Name</dt><dd>{booking.maskedName}</dd></div><div><dt>Phone number</dt><dd>{booking.maskedPhone}</dd></div></dl>
  </section>
}

export default function EnquiriesPage() {
  const navigate = useNavigate()
  const [initialReference] = useState(() => {
    const parameters = new URLSearchParams(window.location.hash.slice(1))
    return parameters.get('reference') ?? ''
  })
  const [identifier, setIdentifier] = useState(initialReference)
  const [loadedIdentifier, setLoadedIdentifier] = useState('')
  const [bookings, setBookings] = useState<BookingSummary[]>([])
  const [refreshing, setRefreshing] = useState(false)
  const [refreshError, setRefreshError] = useState('')
  const [busy, setBusy] = useState(Boolean(initialReference))
  const [error, setError] = useState('')

  useEffect(() => {
    if (!window.location.hash) return
    navigate('/my-enquiries', { replace: true })
    if (!initialReference) return
    const controller = new AbortController()
    lookupBookingSummaries(initialReference, controller.signal)
      .then((found) => { setBookings(found); setLoadedIdentifier(initialReference) })
      .catch((failure: unknown) => { if (!controller.signal.aborted) setError(errorText(failure)) })
      .finally(() => { if (!controller.signal.aborted) setBusy(false) })
    return () => controller.abort()
  }, [initialReference, navigate])

  useEffect(() => {
    if (!loadedIdentifier) return
    const controller = new AbortController()
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return
      lookupBookingSummaries(loadedIdentifier, controller.signal).then((updated) => {
        setBookings(updated)
        setRefreshError('')
      }).catch((failure: unknown) => { if (!controller.signal.aborted) setRefreshError(errorText(failure)) })
    }, 120000)
    return () => { controller.abort(); window.clearInterval(timer) }
  }, [loadedIdentifier])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || refreshing) return
    setBusy(true)
    setError('')
    setBookings([])
    setLoadedIdentifier('')
    setRefreshError('')
    try {
      const requested = indianPhoneNumber(identifier) || identifier.trim().toUpperCase()
      const found = await lookupBookingSummaries(requested)
      setBookings(found)
      setLoadedIdentifier(requested)
    } catch (failure) { setError(errorText(failure)) }
    finally { setBusy(false) }
  }

  async function refreshStatus() {
    if (!loadedIdentifier || refreshing || busy) return
    setRefreshing(true)
    setRefreshError('')
    try {
      const updated = await lookupBookingSummaries(loadedIdentifier)
      setBookings(updated)
    } catch (failure) { setRefreshError(errorText(failure)) }
    finally { setRefreshing(false) }
  }

  return <section className="enquiry-access-page page-width">
    <Link className="text-link" to="/"><ArrowLeft size={16} /> Home</Link>
    <div className="enquiry-access-heading"><BackButton /><ClipboardList size={28} /><div><p className="eyebrow">Your AVELOF journey</p><h1>Check your bookings</h1></div></div>
    <div className="enquiry-access-layout">
      <div className="booking-lookup-panel"><form className="enquiry-lookup-form" onSubmit={submit} aria-busy={busy}>
        <label className="full-field">Booking ID or phone number<input value={identifier} onChange={(event) => setIdentifier(event.target.value)} onBlur={(event) => { const phone = indianPhoneNumber(event.target.value); if (phone) setIdentifier(phone) }} required maxLength={40} autoComplete="off" spellCheck={false} placeholder="Booking ID or 10-digit phone number" /></label>
        <button className="button button-dark" disabled={busy || refreshing} type="submit"><Search size={17} /> {busy ? 'Checking...' : 'View bookings'}</button>
      </form>
        {error && <p className="enquiry-error" role="alert">{error}</p>}
      </div>
      <div className="customer-enquiry-result" aria-live="polite">{bookings.length ? <>
        <div className="booking-result-toolbar"><span>{bookings.length === 1 ? 'Booking request' : `${bookings.length} booking requests`}</span><button className="icon-button" onClick={refreshStatus} disabled={refreshing || busy} title="Refresh booking status" aria-label="Refresh booking status"><RefreshCw size={18} /></button></div>
        <div className="booking-results-list">{bookings.map((booking) => <BookingOverview key={booking.reference} booking={booking} />)}</div>
        {refreshError && <p className="enquiry-error" role="alert">{refreshError}</p>}
      </> : <div className="enquiry-empty"><ClipboardList size={30} /><h2>Your journey, at a glance.</h2><p>Requests are not confirmed until AVELOF checks availability and marks them Confirmed.</p></div>}</div>
    </div>
  </section>
}

function BookingStatusEditor({ enquiry, onSaved }: { enquiry: EnquirySummary; onSaved: (updated: EnquirySummary) => void }) {
  const [status, setStatus] = useState(enquiry.status)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || status === enquiry.status) return
    setBusy(true)
    setError('')
    try { onSaved(await updateBookingStatus(enquiry.reference, status, enquiry.statusVersion)) }
    catch (failure) { setError(errorText(failure)) }
    finally { setBusy(false) }
  }

  return <form className="booking-status-editor" onSubmit={save} aria-busy={busy}>
    <label className="full-field">Booking status<select value={status} onChange={(event) => setStatus(event.target.value as BookingStatus)} disabled={busy}>{statusSteps.map((step) => <option key={step} value={step}>{statusLabels[step]}</option>)}</select></label>
    <button className="button button-dark" type="submit" disabled={busy || status === enquiry.status}><Save size={16} /> {busy ? 'Saving...' : 'Save status'}</button>
    {enquiry.statusUpdatedAt && <p className="privacy-note">Updated {receivedDate(enquiry.statusUpdatedAt)}</p>}
    {error && <p className="enquiry-error" role="alert">{error}</p>}
  </form>
}

export function AdminEnquiriesPage() {
  const navigate = useNavigate()
  // The bare /admin/panel URL is the sign-in page; once signed in, owners start on Itineraries.
  const signInRoute = useLocation().pathname.replace(/\/$/, '') === '/admin/panel'
  const [signedIn, setSignedIn] = useState<boolean | null>(null)
  const [username, setUsername] = useState('')
  const [code, setCode] = useState('')
  const [requiresAuthenticator, setRequiresAuthenticator] = useState(false)
  const [authenticatorCode, setAuthenticatorCode] = useState('')
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')
  const [records, setRecords] = useState<EnquirySummary[]>([])
  const [total, setTotal] = useState(0)
  const [query, setQuery] = useState('')
  const [filters, setFilters] = useState({ page: 1, status: '', reference: '' })
  const [notice, setNotice] = useState('')
  const [deletingReference, setDeletingReference] = useState<string | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    loadAdminEnquiries(filters, controller.signal).then((listing) => {
      if (signInRoute) { navigate('/admin/panel/itineraries', { replace: true }); return }
      setSignedIn(true)
      setRecords(listing.enquiries)
      setTotal(listing.total)
    }).catch((failure: unknown) => {
      if (controller.signal.aborted) return
      setRecords([])
      setTotal(0)
      if (failure instanceof EnquiryAccessError && failure.status === 401) setSignedIn(false)
      else { setSignedIn(false); setError(errorText(failure)) }
    }).finally(() => { if (!controller.signal.aborted) setBusy(false) })
    return () => controller.abort()
  }, [filters, navigate, signInRoute])

  function reload(nextFilters: typeof filters) {
    setBusy(true)
    setError('')
    setFilters(nextFilters)
  }

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const result = await signInAdmin(indianPhoneNumber(username) || username.trim(), code, requiresAuthenticator ? authenticatorCode : undefined)
      setAuthenticatorCode('')
      if ('requiresAuthenticator' in result) {
        setRequiresAuthenticator(true)
        setBusy(false)
        return
      }
      setCode('')
      setRequiresAuthenticator(false)
      setSignedIn(true)
      reload({ page: 1, status: '', reference: '' })
    } catch (failure) { setAuthenticatorCode(''); setError(errorText(failure)); setBusy(false) }
  }

  async function logout() {
    setBusy(true)
    setError('')
    try { await signOutAdmin(); setSignedIn(false); setRecords([]); setTotal(0); setCode(''); setAuthenticatorCode(''); setRequiresAuthenticator(false) }
    catch (failure) { setError(errorText(failure)) }
    finally { setBusy(false) }
  }

  function statusSaved(updated: EnquirySummary) {
    setNotice(`${updated.reference} marked ${statusLabels[updated.status]}.`)
    reload({ ...filters })
  }

  async function removeEnquiry(enquiry: EnquirySummary) {
    if (busy || deletingReference || !window.confirm(`Permanently delete ${enquiry.reference} and all its stored enquiry details? This cannot be undone.`)) return
    setDeletingReference(enquiry.reference)
    setError('')
    try {
      await deleteAdminEnquiry(enquiry.reference, enquiry.statusVersion)
      setNotice(`${enquiry.reference} and its stored details were deleted.`)
      reload({ ...filters, page: records.length === 1 && filters.page > 1 ? filters.page - 1 : filters.page })
    } catch (failure) {
      if (failure instanceof EnquiryAccessError && failure.status === 401) { setSignedIn(false); setRecords([]); setTotal(0) }
      else setError(errorText(failure))
    } finally { setDeletingReference(null) }
  }

  return <section className="enquiry-access-page admin-enquiries-page page-width">
    <Link className="text-link" to="/my-enquiries"><ArrowLeft size={16} /> Check bookings</Link>
    <div className="enquiry-access-heading"><BackButton /><LockKeyhole size={28} /><div><p className="eyebrow">AVELOF owner access</p><h1>{signedIn ? 'Enquiry dashboard' : 'Owner sign-in'}</h1></div></div>
    {error && <p className="enquiry-error" role="alert">{error}</p>}
    {signedIn && notice && <p className="booking-admin-notice" role="status">{notice}</p>}
    {signedIn === null ? <p role="status">Checking your session...</p> : !signedIn ? <form className="enquiry-lookup-form admin-login-form" onSubmit={login} aria-busy={busy}>
      {!requiresAuthenticator ? <>
        <label className="full-field">Username<input type="text" value={username} onChange={(event) => setUsername(event.target.value)} required maxLength={25} autoComplete="username" autoCapitalize="none" spellCheck={false} /></label>
        <label className="full-field">Password<input type="password" value={code} onChange={(event) => setCode(event.target.value)} required maxLength={256} autoComplete="current-password" /></label>
      </> : <>
        <p role="status">Enter the current six-digit code from your authenticator app to finish signing in.</p>
        <label className="full-field">Authenticator code<input type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" required minLength={6} maxLength={6} value={authenticatorCode} onChange={(event) => setAuthenticatorCode(event.target.value.replace(/\D/g, ''))} placeholder="6-digit code" /></label>
        <button className="button button-outline" type="button" disabled={busy} onClick={() => { setRequiresAuthenticator(false); setAuthenticatorCode(''); setCode(''); setError('') }}>Back to password sign-in</button>
      </>}
      <button className="button button-dark" disabled={busy} type="submit"><LockKeyhole size={17} /> {busy ? 'Signing in...' : requiresAuthenticator ? 'Verify and sign in' : 'Sign in'}</button>
    </form> : <>
      <AdminSectionNav current="Enquiries" />
      <OwnerPushNotifications />
      <AdminPricing />
      <div className="admin-enquiry-toolbar">
        <strong>{total} {total === 1 ? 'enquiry' : 'enquiries'}</strong>
        <form className="admin-enquiry-search" onSubmit={(event) => { event.preventDefault(); reload({ ...filters, reference: query.trim().toUpperCase(), page: 1 }) }}>
          <label className="full-field"><span className="sr-only">Search booking enquiry ID</span><input value={query} onChange={(event) => setQuery(event.target.value.toUpperCase())} maxLength={40} pattern="[A-Z0-9_]*" placeholder="Booking enquiry ID" disabled={busy} /></label>
          <button type="submit" className="icon-button" title="Search by enquiry ID" aria-label="Search by enquiry ID" disabled={busy}><Search size={19} /></button>
        </form>
        <label className="full-field admin-status-filter"><span className="sr-only">Filter by status</span><select value={filters.status} onChange={(event) => reload({ ...filters, status: event.target.value, page: 1 })} disabled={busy}><option value="">All statuses</option>{statusSteps.map((status) => <option key={status} value={status}>{statusLabels[status]}</option>)}</select></label>
        <button className="icon-button" title="Refresh enquiries" aria-label="Refresh enquiries" disabled={busy} onClick={() => reload({ ...filters })}><RefreshCw size={19} /></button>
        <button className="button confirmation-close" disabled={busy} onClick={logout}><LogOut size={17} /> Sign out</button>
      </div>
      {busy && <p role="status">Loading enquiries...</p>}
      <div className="admin-enquiry-list">{records.map((record) => <details className="admin-enquiry-record" key={record.reference}>
        <summary><span><strong>{record.reference}</strong><small>{typeLabels[record.kind]}</small></span><span>{record.fields.fullName}<small>{record.fields.phoneNumber}</small></span><time dateTime={record.createdAt}>{receivedDate(record.createdAt)}</time><span className={`enquiry-status status-${record.status}`}>{statusLabels[record.status]}</span><ChevronDown size={18} /></summary>
        <EnquiryDetails enquiry={record} />
        <BookingStatusEditor key={`${record.reference}:${record.statusVersion}`} enquiry={record} onSaved={statusSaved} />
        <button className="button admin-record-delete" disabled={busy || Boolean(deletingReference)} onClick={() => removeEnquiry(record)}><Trash2 size={16} /> {deletingReference === record.reference ? 'Deleting...' : 'Delete booking record'}</button>
      </details>)}</div>
      {!records.length && !busy && <p className="enquiry-empty" role="status">No enquiries match these filters.</p>}
      <div className="admin-enquiry-pagination"><span>{total ? `${(filters.page - 1) * 25 + 1}-${Math.min(filters.page * 25, total)} of ${total}` : '0 enquiries'}</span><button className="icon-button" title="Previous page" aria-label="Previous page" disabled={busy || filters.page <= 1} onClick={() => reload({ ...filters, page: filters.page - 1 })}><ChevronLeft size={20} /></button><button className="icon-button" title="Next page" aria-label="Next page" disabled={busy || filters.page * 25 >= total} onClick={() => reload({ ...filters, page: filters.page + 1 })}><ChevronRight size={20} /></button></div>
    </>}
  </section>
}