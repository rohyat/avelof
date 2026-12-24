import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { CalendarDays, Download, Pencil, Plus, Save } from 'lucide-react'
import AdminSectionNav from '../components/AdminSectionNav'
import { rentalCars } from '../data/catalog'
import { hotelLocationsByRegion, regions } from '../data/regions'
import { itineraryBuilderDestinations } from '../data/itineraryBuilder'
import { hotelsInLocation, useRegisteredHotels, HotelError } from '../services/hotelService'
import { bookingDates, ownerBookingFieldsSchema } from '../services/ownerBookingSchema'
import type { OwnerBooking } from '../services/ownerBookingSchema'
import { bookingStatus, bookingStatusLabels, localToday, nightDates, nightRowsFromStays, staysFromNights } from '../services/ownerBookingNights'
import { isSettled, settledAmounts } from '../services/ownerBookingMoney'
import type { NightRow } from '../services/ownerBookingNights'
import { exportOwnerBookings, listOwnerBookings, saveOwnerBooking } from '../services/ownerBookingService'
import { unlockBookings, unlockPdf } from '../services/enquiryAccessService'
import './guestManagement.css'
import './ownerBookings.css'

type NightEditor = { location: string; hotel: string; total: string; paid: string }
type Editor = { id: string; previous?: OwnerBooking; reference: string; guestName: string; phone: string; vehicle: string; startDate: string; endDate: string; routes: Record<string, string>; nights: Record<string, NightEditor>; total: string; paid: string; driverVehicleTotal: string; driverVehiclePaid: string; unionCabIncluded: boolean; unionCabTotal: string; extraCharges: string; settleOnComplete: boolean }
const blankNight: NightEditor = { location: '', hotel: '', total: '', paid: '' }
const allPlaces: string[] = regions.flatMap(region => [...hotelLocationsByRegion[region]])
const newEditor = (): Editor => ({ id: crypto.randomUUID(), reference: '', guestName: '', phone: '', vehicle: '', startDate: '', endDate: '', routes: {}, nights: {}, total: '', paid: '', driverVehicleTotal: '', driverVehiclePaid: '', unionCabIncluded: false, unionCabTotal: '', extraCharges: '', settleOnComplete: true })
const toRupees = (paise: number) => (paise / 100).toFixed(2)
const formatMoney = (paise: number) => `₹${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const hotelWithPlace = (stay: { hotel: string; place: string }) => `${stay.hotel}${stay.place ? ` (${stay.place})` : ' (place not entered)'}`
function paise(value: string) {
  if (!/^\d+(?:\.\d{1,2})?$/.test(value.trim())) return NaN
  const [whole, fraction = ''] = value.trim().split('.')
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0'))
}
const optionalPaise = (value: string) => value.trim() ? paise(value) : 0
const balanceText = (total: string, paid: string) => {
  const due = optionalPaise(total)
  const done = optionalPaise(paid)
  return Number.isFinite(due) && Number.isFinite(done) && done <= due ? formatMoney(due - done) : 'Enter valid amounts'
}
const dayTypes = ['Travel', 'Leisure'] as const
const dayPlaces = itineraryBuilderDestinations.map(place => place.name)
// Stored routes are "Type: Place"; older free-text routes are kept as a place.
function parseRoute(route: string): { type: string; place: string } {
  const match = /^(Travel|Leisure): (.+)$/.exec(route)
  if (match) return { type: match[1], place: match[2] }
  if (route === 'Travel' || route === 'Leisure') return { type: route, place: '' }
  return { type: '', place: route }
}
const routeText = (type: string, place: string) => type && place ? `${type}: ${place}` : type || place
const errorText = (error: unknown) => error instanceof HotelError ? error.message : 'The booking request could not be confirmed. Please try again.'
const isLocked = (failure: unknown) => failure instanceof HotelError && failure.status === 403
const isPdfLocked = (failure: unknown) => failure instanceof HotelError && failure.status === 423
const uniqueNames = (names: string[]) => [...new Map(names.map(name => [name.trim().toLowerCase(), name.trim()] as const)).values()].sort((a, b) => a.localeCompare(b))
const totalFor = (list: { name: string; total: number; paid: number }[], name: string) => list.find(item => item.name.toLowerCase() === name.toLowerCase()) ?? { name, total: 0, paid: 0 }

export default function OwnerBookingsPage() {
  const [filters, setFilters] = useState({ page: 1, search: '', date: '', revision: 0 })
  const [search, setSearch] = useState('')
  const [date, setDate] = useState(localToday)
  const [listing, setListing] = useState<Awaited<ReturnType<typeof listOwnerBookings>> | null>(null)
  const [signedOut, setSignedOut] = useState<boolean | null>(null)
  const [locked, setLocked] = useState(false)
  const [unlockCode, setUnlockCode] = useState('')
  const [authenticatorCode, setAuthenticatorCode] = useState('')
  const [needsAuthenticator, setNeedsAuthenticator] = useState(false)
  const [unlocking, setUnlocking] = useState(false)
  const [unlockError, setUnlockError] = useState('')
  const [pdfLocked, setPdfLocked] = useState(false)
  const [pendingPdf, setPendingPdf] = useState<{ booking?: OwnerBooking } | null>(null)
  const [pdfCode, setPdfCode] = useState('')
  const [pdfAuthenticatorCode, setPdfAuthenticatorCode] = useState('')
  const [pdfNeedsAuthenticator, setPdfNeedsAuthenticator] = useState(false)
  const [pdfUnlocking, setPdfUnlocking] = useState(false)
  const [pdfUnlockError, setPdfUnlockError] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [editor, setEditor] = useState<Editor | null>(null)
  const inFlight = useRef(false)
  const exportInFlight = useRef(false)
  const [hotelPick, setHotelPick] = useState('')
  const [vehiclePick, setVehiclePick] = useState('')
  const kashmir = useRegisteredHotels(true, undefined, 'Kashmir')
  const ladakh = useRegisteredHotels(true, undefined, 'Ladakh')
  const jammu = useRegisteredHotels(true, undefined, 'Jammu')

  useEffect(() => {
    const controller = new AbortController()
    listOwnerBookings(filters.page, filters.search, filters.date, controller.signal).then(result => {
      setListing(result); setSignedOut(false); setLocked(false); setError('')
    }).catch((failure: unknown) => {
      if (controller.signal.aborted) return
      setListing(null)
      if (failure instanceof HotelError && failure.status === 401) { setSignedOut(true); setEditor(null) }
      else if (isLocked(failure)) { setSignedOut(false); setLocked(true); setListing(null) }
      else setError(errorText(failure))
    }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [filters])

  function reload(page = filters.page, nextSearch = filters.search, nextDate = filters.date) {
    setLoading(true)
    setFilters(current => ({ page, search: nextSearch, date: nextDate, revision: current.revision + 1 }))
  }
  async function unlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (unlocking) return
    setUnlocking(true); setUnlockError('')
    try {
      const result = await unlockBookings(unlockCode, needsAuthenticator ? authenticatorCode : undefined)
      if ('requiresAuthenticator' in result) { setNeedsAuthenticator(true); setUnlockError('Enter the 6-digit code from your authenticator app.'); return }
      setLocked(false); setUnlockCode(''); setAuthenticatorCode(''); setNeedsAuthenticator(false)
      reload(1)
    } catch (failure) {
      setUnlockError(failure instanceof Error ? failure.message : 'Bookings could not be unlocked. Please try again.')
    } finally { setUnlocking(false) }
  }
  async function unlockPdfDownloads(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pdfUnlocking) return
    setPdfUnlocking(true); setPdfUnlockError('')
    try {
      const result = await unlockPdf(pdfCode, pdfNeedsAuthenticator ? pdfAuthenticatorCode : undefined)
      if ('requiresAuthenticator' in result) { setPdfNeedsAuthenticator(true); setPdfUnlockError('Enter the 6-digit code from your authenticator app.'); return }
      const pending = pendingPdf
      setPdfLocked(false); setPendingPdf(null); setPdfCode(''); setPdfAuthenticatorCode(''); setPdfNeedsAuthenticator(false)
      if (pending) await download('pdf', pending.booking)
      else setNotice('PDF downloads unlocked.')
    } catch (failure) {
      if (failure instanceof HotelError && failure.status === 401) { setSignedOut(true); setListing(null); setEditor(null) }
      else setPdfUnlockError(failure instanceof Error ? failure.message : 'PDF downloads could not be unlocked. Please try again.')
    } finally { setPdfUnlocking(false) }
  }
  function edit(booking: OwnerBooking) {
    if (editor && !window.confirm('Discard your unsaved booking changes?')) return
    setError(''); setNotice('')
    // Completed bookings with untouched payments open with paid equal to the full amounts.
    const settled = isSettled(booking, localToday())
    const nightRows = nightRowsFromStays(nightDates(booking.startDate, booking.endDate), booking.stays)
    const nights = Object.fromEntries(nightRows.map(night => [night.date, { location: night.location, hotel: night.hotel, total: night.hotel ? toRupees(night.total) : '', paid: night.hotel ? toRupees(settled ? night.total : night.paid) : '' }]))
    setEditor({ ...booking, previous: booking, routes: Object.fromEntries(booking.days.map(day => [day.date, day.route])), nights, total: toRupees(booking.total), paid: toRupees(settled ? booking.total : booking.paid), driverVehicleTotal: toRupees(booking.driverVehicleTotal), driverVehiclePaid: toRupees(settled ? booking.driverVehicleTotal : booking.driverVehiclePaid), unionCabIncluded: booking.unionCabTotal > 0, unionCabTotal: toRupees(booking.unionCabTotal), extraCharges: toRupees(booking.extraCharges), settleOnComplete: booking.settleOnComplete })
  }
  function markPaidEdited() {
    setEditor(current => current ? { ...current, settleOnComplete: false } : current)
  }
  function changeDay(day: string, patch: { type?: string; place?: string }) {
    setEditor(current => {
      if (!current) return current
      const next = { ...parseRoute(current.routes[day] ?? ''), ...patch }
      return { ...current, routes: { ...current.routes, [day]: routeText(next.type, next.place) } }
    })
  }
  function changeNight(date: string, patch: Partial<NightEditor>) {
    setEditor(current => current ? { ...current, nights: { ...current.nights, [date]: { ...(current.nights[date] ?? blankNight), ...patch } } } : current)
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!editor || inFlight.current) return
    const dates = bookingDates(editor.startDate, editor.endDate)
    const nights = nightDates(editor.startDate, editor.endDate)
    const lostRoutes = Object.entries(editor.routes).some(([day, route]) => route.trim() && !dates.includes(day))
    const lostNights = Object.entries(editor.nights).some(([date, night]) => !nights.includes(date) && (night.hotel.trim() || night.location || night.total.trim() || night.paid.trim()))
    if ((lostRoutes || lostNights) && !window.confirm('Changing the dates removes route or night entries outside the new trip. Continue?')) return
    const rows: NightRow[] = []
    for (const date of nights) {
      const night = editor.nights[date] ?? blankNight
      const hotel = night.hotel.trim()
      if (!hotel) {
        if (night.location || night.total.trim() || night.paid.trim()) { setError(`Enter the hotel name for ${date}, or clear that night.`); return }
        rows.push({ date, location: '', hotel: '', total: 0, paid: 0 })
        continue
      }
      const total = paise(night.total)
      const advance = paise(night.paid)
      if (!Number.isFinite(total) || !Number.isFinite(advance)) { setError(`Enter valid hotel amounts for ${date}.`); return }
      rows.push({ date, location: night.location, hotel, total, paid: advance })
    }
    const parsed = ownerBookingFieldsSchema.safeParse({
      reference: editor.reference, guestName: editor.guestName, phone: editor.phone, vehicle: editor.vehicle,
      startDate: editor.startDate, endDate: editor.endDate, days: dates.map(day => ({ date: day, route: editor.routes[day] ?? '' })),
      stays: staysFromNights(rows),
      total: paise(editor.total), paid: paise(editor.paid),
      driverVehicleTotal: optionalPaise(editor.driverVehicleTotal), driverVehiclePaid: optionalPaise(editor.driverVehiclePaid), unionCabTotal: editor.unionCabIncluded ? optionalPaise(editor.unionCabTotal) : 0, extraCharges: optionalPaise(editor.extraCharges), settleOnComplete: editor.settleOnComplete,
    })
    if (!parsed.success) { setError(parsed.error.issues.map(issue => issue.message).join(' ')); return }
    inFlight.current = true; setBusy(true); setError(''); setNotice('')
    try {
      await saveOwnerBooking(editor.id, parsed.data, editor.previous)
      setEditor(null); setNotice('Booking saved.'); reload(1)
    } catch (failure) {
      if (failure instanceof HotelError && failure.status === 401) { setSignedOut(true); setListing(null); setEditor(null) }
      else if (isLocked(failure)) setLocked(true)
      else setError(errorText(failure))
    } finally { inFlight.current = false; setBusy(false) }
  }
  async function download(format: 'excel' | 'pdf', booking?: OwnerBooking) {
    if (exportInFlight.current) return
    exportInFlight.current = true; setExporting(true); setError(''); setNotice('')
    try {
      const records = await exportOwnerBookings(booking ? '' : filters.search, booking ? '' : filters.date, booking?.id, format)
      const { downloadBookingsExcel, downloadBookingsPdf } = await import('../services/ownerBookingExport')
      const filename = booking ? booking.reference.replace(/[\\/:*?"<>|]/g, '-') : `avelof-bookings-${localToday()}`
      if (format === 'excel') await downloadBookingsExcel(records, filename)
      else await downloadBookingsPdf(records, filename)
      setNotice(`Download started for ${records.length} ${records.length === 1 ? 'booking' : 'bookings'}. Keep the file private.`)
    } catch (failure) {
      if (failure instanceof HotelError && failure.status === 401) { setSignedOut(true); setListing(null); setEditor(null) }
      else if (isLocked(failure)) setLocked(true)
      else if (isPdfLocked(failure)) { setPendingPdf({ booking }); setPdfLocked(true); setPdfUnlockError('') }
      else setError(failure instanceof Error ? failure.message : 'The download could not be created. Please try again.')
    } finally { exportInFlight.current = false; setExporting(false) }
  }

  const dates = editor ? bookingDates(editor.startDate, editor.endDate) : []
  const nights = editor ? nightDates(editor.startDate, editor.endDate) : []
  const today = localToday()
  const hotels = [...kashmir.hotels, ...ladakh.hotels, ...jammu.hotels]
  const hotelSources = [{ region: 'Kashmir', result: kashmir }, { region: 'Ladakh', result: ladakh }, { region: 'Jammu', result: jammu }]
  const hotelNames = uniqueNames([...hotels.map(hotel => hotel.name), ...(listing?.partners.hotels.map(hotel => hotel.name) ?? [])])
  const vehicleNames = uniqueNames([...rentalCars.map(car => car.name), ...(listing?.partners.vehicles.map(vehicle => vehicle.name) ?? [])])
  const hotelTotal = totalFor(listing?.partners.hotels ?? [], hotelPick)
  const vehicleTotal = totalFor(listing?.partners.vehicles ?? [], vehiclePick)
  return <section className="enquiry-access-page page-width guest-management owner-bookings">
    <p className="eyebrow">AVELOF owner access</p><h1>Bookings</h1>
    <AdminSectionNav current="Bookings" />
    {signedOut === null ? error ? <p role="alert" className="enquiry-error">{error} <button type="button" onClick={() => reload()}>Retry</button></p> : <p role="status">Checking owner access...</p> : signedOut ? <p>Sign in through <Link to="/admin/panel">Owner sign-in</Link> to manage bookings.</p> : locked ? <form className="guest-editor booking-unlock" onSubmit={unlock}>
      <h2>Confirm to open bookings</h2>
      <p>Bookings hold private guest and payment details. Enter your bookings code again to continue.</p>
      <div className="guest-editor-fields">
        <label>Bookings code<input type="password" required autoComplete="current-password" value={unlockCode} onChange={event => setUnlockCode(event.target.value)} /></label>
        {needsAuthenticator && <label>Authenticator code<input required inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code" value={authenticatorCode} onChange={event => setAuthenticatorCode(event.target.value)} /></label>}
      </div>
      {unlockError && <p role="alert" className="enquiry-error">{unlockError}</p>}
      <button type="submit" className="button button-dark" disabled={unlocking}>{unlocking ? 'Checking...' : 'Unlock bookings'}</button>
    </form> : <>
      <p>Private working records for your trips. Amounts are entered totals, not a payment history.</p>
      <div className="guest-toolbar">
        <form className="admin-enquiry-search" onSubmit={event => { event.preventDefault(); reload(1, search.trim(), filters.date) }}><label><span className="sr-only">Search booking ID, guest or phone</span><input value={search} onChange={event => setSearch(event.target.value)} maxLength={100} placeholder="Search booking ID, guest or phone" /></label><button className="button button-outline" disabled={loading}>Search</button></form>
        <button type="button" className="button button-dark" disabled={busy} onClick={() => { if (editor && !window.confirm('Discard your unsaved booking changes?')) return; setError(''); setNotice(''); setEditor(newEditor()) }}><Plus size={16} /> Add booking</button>
      </div>
      <div className="booking-view-controls"><button type="button" className="button button-outline" aria-pressed={!filters.date} onClick={() => reload(1, filters.search, '')}>All bookings</button><label>Daily overview<input type="date" value={date} onChange={event => setDate(event.target.value)} /></label><button type="button" className="button button-outline" disabled={!date} onClick={() => reload(1, filters.search, date)}><CalendarDays size={16} /> Show day</button></div>
      <div className="booking-export-controls" aria-label="Export matching bookings">
        <p>Download all bookings matching the applied search and date filters, including other pages. Files contain private guest and payment details.</p>
        <button type="button" className="button button-outline" disabled={exporting || loading || !listing?.total} onClick={() => void download('excel')}><Download size={16} /> {exporting ? 'Preparing download...' : 'Download matching Excel'}</button>
        <button type="button" className="button button-outline" disabled={exporting || loading || !listing?.total} onClick={() => void download('pdf')}><Download size={16} /> Download matching PDF</button>
      </div>
      {pdfLocked && <form className="guest-editor booking-unlock" onSubmit={unlockPdfDownloads}>
        <h2>Confirm to download PDFs</h2>
        <p>PDF files are protected separately. Enter your PDF code to continue.</p>
        <div className="guest-editor-fields">
          <label>PDF code<input type="password" required autoComplete="off" value={pdfCode} onChange={event => setPdfCode(event.target.value)} /></label>
          {pdfNeedsAuthenticator && <label>Authenticator code<input required inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code" value={pdfAuthenticatorCode} onChange={event => setPdfAuthenticatorCode(event.target.value)} /></label>}
        </div>
        {pdfUnlockError && <p role="alert" className="enquiry-error">{pdfUnlockError}</p>}
        <button type="submit" className="button button-dark" disabled={pdfUnlocking}>{pdfUnlocking ? 'Checking...' : 'Unlock PDF downloads'}</button>
      </form>}
      {notice && <p role="status">{notice}</p>}
      {error && <p className="enquiry-error" role="alert">{error}</p>}
      {editor && <form className="guest-editor booking-editor" onSubmit={save}>
        <fieldset disabled={busy}>
          <h2>{editor.previous ? 'Edit booking' : 'Add booking'}</h2>
          <div className="guest-editor-fields">
            <label>Guest name<input required maxLength={100} value={editor.guestName} onChange={event => setEditor({ ...editor, guestName: event.target.value })} /></label>
            <label>Start date<input required type="date" value={editor.startDate} onChange={event => setEditor({ ...editor, startDate: event.target.value })} /></label>
            <label>End date<input required type="date" min={editor.startDate || undefined} value={editor.endDate} onChange={event => setEditor({ ...editor, endDate: event.target.value })} /></label>
            <label>Vehicle<select required value={editor.vehicle} onChange={event => setEditor({ ...editor, vehicle: event.target.value })}><option value="">Choose a vehicle</option>{editor.vehicle && !rentalCars.some(car => car.name === editor.vehicle) && <option>{editor.vehicle}</option>}{rentalCars.map(car => <option key={car.id}>{car.name}</option>)}</select></label>
          </div>
          {editor.startDate && editor.endDate && !dates.length && <p role="alert" className="enquiry-error">Choose an end date on or after the start date, for a trip of at most 31 days.</p>}
          {nights.length > 0 && <><h3>Night stays · {nights.length} {nights.length === 1 ? 'night' : 'nights'}</h3><p>Choose the location and hotel for each night. Consecutive nights at the same hotel are saved as one stay. Enter the hotel total and amount paid on the first night of a stay.</p>
            {hotelSources.some(({ result }) => result.error) && <p role="alert" className="enquiry-error">Some hotel options could not be loaded. You can type a hotel name. {hotelSources.map(({ region, result }) => result.error ? <button key={region} type="button" onClick={result.reload}>Retry {region}</button> : null)}</p>}
            {nights.map((date, index) => {
              const night = editor.nights[date] ?? blankNight
              const options = [...new Set((night.location ? hotelsInLocation(hotels, [night.location]) : hotels).map(hotel => hotel.name))].sort()
              const total = paise(night.total)
              const advance = paise(night.paid)
              return <div key={date} className="booking-stay"><div className="booking-stay-heading"><strong>Night {index + 1} · {date}</strong></div><div className="guest-editor-fields">
                <label>Location · {date}<select value={night.location} onChange={event => changeNight(date, { location: event.target.value })}><option value="">Choose a location</option>{night.location && !allPlaces.includes(night.location) && <option>{night.location}</option>}{regions.map(region => <optgroup key={region} label={region}>{hotelLocationsByRegion[region].map(place => <option key={place}>{place}</option>)}</optgroup>)}</select></label>
                <label>Hotel · {date}<input list={`night-hotels-${index}`} maxLength={120} value={night.hotel} placeholder="Type or choose a hotel" onChange={event => changeNight(date, { hotel: event.target.value })} /></label>
                <datalist id={`night-hotels-${index}`}>{options.map(name => <option key={name} value={name} />)}</datalist>
                <label>Hotel total (₹) · {date}<input type="number" min="0" max="10000000" step="0.01" value={night.total} onChange={event => changeNight(date, { total: event.target.value })} /></label>
                <label>Paid to hotel (₹) · {date}<input type="number" min="0" max="10000000" step="0.01" value={night.paid} onChange={event => { changeNight(date, { paid: event.target.value }); markPaidEdited() }} /></label>
                {night.hotel.trim() && <p>Hotel balance: {Number.isFinite(total) && Number.isFinite(advance) && advance <= total ? formatMoney(total - advance) : 'Enter valid amounts'}</p>}
              </div></div>
            })}</>}
          {dates.length > 0 && <><h3>Daily itinerary · {dates.length} {dates.length === 1 ? 'day' : 'days'}, {dates.length - 1} {dates.length === 2 ? 'night' : 'nights'}</h3><div className="booking-days">{dates.map((day, index) => { const route = parseRoute(editor.routes[day] ?? ''); return <div className="booking-day" key={day}><p>Day {index + 1} · {day}</p><label>Day type<select value={route.type} onChange={event => changeDay(day, { type: event.target.value })}><option value="">Choose type</option>{dayTypes.map(type => <option key={type}>{type}</option>)}</select></label><label>Destination<select value={route.place} onChange={event => changeDay(day, { place: event.target.value })}><option value="">Choose destination</option>{route.place && !dayPlaces.includes(route.place) && <option>{route.place}</option>}{dayPlaces.map(place => <option key={place}>{place}</option>)}</select></label></div> })}</div></>}
          <h3>Guest payments</h3><div className="guest-editor-fields"><label>Booking total (₹)<input required type="number" min="0" max="10000000" step="0.01" value={editor.total} onChange={event => setEditor({ ...editor, total: event.target.value })} /></label><label>Guest paid (₹)<input required type="number" min="0" max="10000000" step="0.01" value={editor.paid} onChange={event => setEditor({ ...editor, paid: event.target.value, settleOnComplete: false })} /></label><p>Guest balance: {Number.isFinite(paise(editor.total)) && Number.isFinite(paise(editor.paid)) && paise(editor.paid) <= paise(editor.total) ? formatMoney(paise(editor.total) - paise(editor.paid)) : 'Enter valid amounts'}</p></div>
          <h3>Driver, vehicle, union cabs and extra charges</h3><div className="guest-editor-fields">
            <label>Driver and vehicle amount (₹)<input type="number" min="0" max="10000000" step="0.01" value={editor.driverVehicleTotal} onChange={event => setEditor({ ...editor, driverVehicleTotal: event.target.value })} /></label>
            <label>Paid to driver and vehicle (₹)<input type="number" min="0" max="10000000" step="0.01" value={editor.driverVehiclePaid} onChange={event => setEditor({ ...editor, driverVehiclePaid: event.target.value, settleOnComplete: false })} /></label>
            <p>Driver and vehicle balance: {balanceText(editor.driverVehicleTotal, editor.driverVehiclePaid)}</p>
            <label className="booking-checkbox"><input type="checkbox" checked={editor.unionCabIncluded} onChange={event => setEditor({ ...editor, unionCabIncluded: event.target.checked })} /> Union cabs included</label>
            {editor.unionCabIncluded && <label>Union cab price (₹)<input required type="number" min="0" max="10000000" step="0.01" value={editor.unionCabTotal} onChange={event => setEditor({ ...editor, unionCabTotal: event.target.value })} /></label>}
            <label>Extra charges (₹)<input type="number" min="0" max="10000000" step="0.01" value={editor.extraCharges} onChange={event => setEditor({ ...editor, extraCharges: event.target.value })} /></label>
          </div>
          <label className="booking-checkbox"><input type="checkbox" checked={editor.settleOnComplete} onChange={event => setEditor({ ...editor, settleOnComplete: event.target.checked })} /> When the trip is completed, mark remaining balances as paid</label>
          <h3>Contact and reference</h3><div className="guest-editor-fields">
            <label>Booking ID<input required maxLength={60} value={editor.reference} onChange={event => setEditor({ ...editor, reference: event.target.value })} /></label>
            <label>Guest phone<input required type="tel" inputMode="tel" maxLength={30} value={editor.phone} onChange={event => setEditor({ ...editor, phone: event.target.value })} /></label>
          </div>
          <div className="guest-actions"><button className="button button-dark" type="submit"><Save size={16} /> {busy ? 'Saving...' : 'Save booking'}</button><button type="button" className="button button-outline" onClick={() => { if (window.confirm('Discard your unsaved booking changes?')) { setEditor(null); setError('') } }}>Cancel</button></div>
        </fieldset>
      </form>}
      {loading ? <p role="status">Loading bookings...</p> : listing && <><section className="booking-dashboard" aria-label="Sales, charges and profit"><h2>Sales, charges and profit</h2><div className="booking-circles"><div className="booking-circle circle-sales"><span>Total sales</span><strong>{formatMoney(listing.summary.sales)}</strong></div><div className="booking-circle circle-charges"><span>Charges</span><strong>{formatMoney(listing.summary.charges)}</strong></div><div className="booking-circle circle-profit"><span>Profit</span><strong>{formatMoney(listing.summary.profit)}</strong></div></div><dl className="booking-breakdown"><div><dt>Hotels</dt><dd>{formatMoney(listing.summary.hotelCost)}</dd></div><div><dt>Cabs (driver, vehicle and union cabs)</dt><dd>{formatMoney(listing.summary.cabCost)}</dd></div><div><dt>Extra charges</dt><dd>{formatMoney(listing.summary.extraCharges)}</dd></div></dl></section><section className="booking-lookups" aria-label="Hotel and transport totals"><div className="booking-lookup"><label>Hotel<select value={hotelPick} onChange={event => setHotelPick(event.target.value)}><option value="">Choose a hotel</option>{hotelNames.map(name => <option key={name} value={name}>{name}</option>)}</select></label>{hotelPick && <dl><div><dt>Total given since you started</dt><dd>{formatMoney(hotelTotal.total)}</dd></div><div><dt>Paid</dt><dd>{formatMoney(hotelTotal.paid)}</dd></div><div><dt>Balance</dt><dd>{formatMoney(hotelTotal.total - hotelTotal.paid)}</dd></div></dl>}</div><div className="booking-lookup"><label>Transport (vehicle and driver, without union cabs)<select value={vehiclePick} onChange={event => setVehiclePick(event.target.value)}><option value="">Choose a vehicle</option>{vehicleNames.map(name => <option key={name} value={name}>{name}</option>)}</select></label>{vehiclePick && <dl><div><dt>Total paid to vehicle and driver</dt><dd>{formatMoney(vehicleTotal.total)}</dd></div><div><dt>Paid</dt><dd>{formatMoney(vehicleTotal.paid)}</dd></div><div><dt>Balance</dt><dd>{formatMoney(vehicleTotal.total - vehicleTotal.paid)}</dd></div></dl>}</div></section><h2>{filters.date ? `Bookings on ${filters.date}` : 'All bookings'}</h2><p>{listing.total} {listing.total === 1 ? 'booking' : 'bookings'}</p><ul className="guest-list">{listing.bookings.map(booking => {
        const amounts = settledAmounts(booking, today)
        const status = bookingStatus(booking.startDate, booking.endDate, today)
        const selectedDay = booking.days.find(day => day.date === filters.date)
        const selectedStay = booking.stays.find(stay => stay.checkIn <= filters.date && filters.date < stay.checkOut)
        const checkingOut = booking.stays.find(stay => stay.checkOut === filters.date)
        const financialStay = selectedStay ?? checkingOut
        const financialPaid = financialStay ? amounts.hotelPaid[booking.stays.indexOf(financialStay)] : 0
        return <li className="guest-record booking-record" key={booking.id}><div className="booking-record-heading"><div><dl className="booking-identity"><div><dt>Booking ID</dt><dd>{booking.reference}</dd></div><div><dt>Guest</dt><dd>{booking.guestName}</dd></div></dl><p>{booking.startDate} to {booking.endDate} · {booking.vehicle}</p><p><span className={`booking-status booking-status-${status}`}>{bookingStatusLabels[status]}</span></p></div><button type="button" className="button button-outline" disabled={busy} onClick={() => edit(booking)}><Pencil size={16} /> Edit</button></div>
          {filters.date && <><p><strong>Day {booking.days.findIndex(day => day.date === filters.date) + 1}:</strong> {selectedDay?.route || 'Route not entered'} · {selectedStay ? `Stay: ${hotelWithPlace(selectedStay)}` : 'No overnight stay entered'}{checkingOut ? ` · Checkout: ${hotelWithPlace(checkingOut)}` : ''}</p>
            {financialStay && <p>{hotelWithPlace(financialStay)} · Hotel total: {formatMoney(financialStay.total)} · Paid: {formatMoney(financialPaid)} · Balance: {formatMoney(financialStay.total - financialPaid)}</p>}
            <p>Guest balance: {formatMoney(booking.total - amounts.guestPaid)} </p></>}
          <details><summary>View booking details</summary><p>Phone: {booking.phone}</p><p>Guest total: {formatMoney(booking.total)} · Paid: {formatMoney(amounts.guestPaid)} · Balance: {formatMoney(booking.total - amounts.guestPaid)}</p><p>Driver and vehicle: {formatMoney(booking.driverVehicleTotal)} · Paid: {formatMoney(amounts.driverVehiclePaid)} · Balance: {formatMoney(booking.driverVehicleTotal - amounts.driverVehiclePaid)}</p><p>Union cab price: {formatMoney(booking.unionCabTotal)}</p><p>Extra charges: {formatMoney(booking.extraCharges)}</p><h3>Daily itinerary</h3><ol>{booking.days.map(day => <li key={day.date}>{day.date}: {day.route || 'Route not entered'}</li>)}</ol><h3>Hotel stays</h3>{booking.stays.length ? <ul>{booking.stays.map((stay, index) => <li key={`${stay.checkIn}-${index}`}>{hotelWithPlace(stay)} · {stay.checkIn} to {stay.checkOut} · Total {formatMoney(stay.total)} · Paid {formatMoney(amounts.hotelPaid[index])} · Balance {formatMoney(stay.total - amounts.hotelPaid[index])}</li>)}</ul> : <p>No hotel stays entered.</p>}<div className="booking-record-downloads"><button type="button" className="button button-outline" disabled={exporting} onClick={() => void download('pdf', booking)}><Download size={16} /> Download booking PDF</button></div></details>
        </li>
      })}</ul><div className="guest-pagination"><button type="button" className="button button-outline" disabled={filters.page <= 1} onClick={() => reload(filters.page - 1)}>Previous</button><span>Page {filters.page}</span><button type="button" className="button button-outline" disabled={filters.page * 25 >= listing.total} onClick={() => reload(filters.page + 1)}>Next</button></div></>}
    </>}
  </section>
}
