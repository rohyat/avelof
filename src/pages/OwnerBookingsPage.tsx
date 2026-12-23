import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { CalendarDays, Download, Pencil, Plus, Save } from 'lucide-react'
import AdminSectionNav from '../components/AdminSectionNav'
import { rentalCars } from '../data/catalog'
import { useRegisteredHotels, HotelError } from '../services/hotelService'
import { bookingDates, ownerBookingFieldsSchema } from '../services/ownerBookingSchema'
import type { OwnerBooking } from '../services/ownerBookingSchema'
import { exportOwnerBookings, listOwnerBookings, saveOwnerBooking } from '../services/ownerBookingService'
import './guestManagement.css'
import './ownerBookings.css'

type StayEditor = { key: string; hotel: string; place: string; checkIn: string; checkOut: string; total: string; paid: string }
type Editor = { id: string; previous?: OwnerBooking; reference: string; guestName: string; phone: string; vehicle: string; startDate: string; endDate: string; routes: Record<string, string>; stays: StayEditor[]; total: string; paid: string; unionIncluded: boolean; unionDetails: string }
const newEditor = (): Editor => ({ id: crypto.randomUUID(), reference: '', guestName: '', phone: '', vehicle: '', startDate: '', endDate: '', routes: {}, stays: [], total: '', paid: '', unionIncluded: false, unionDetails: '' })
const toRupees = (paise: number) => (paise / 100).toFixed(2)
const formatMoney = (paise: number) => `₹${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const hotelWithPlace = (stay: { hotel: string; place: string }) => `${stay.hotel}${stay.place ? ` (${stay.place})` : ' (place not entered)'}`
function paise(value: string) {
  if (!/^\d+(?:\.\d{1,2})?$/.test(value.trim())) return NaN
  const [whole, fraction = ''] = value.trim().split('.')
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0'))
}
const errorText = (error: unknown) => error instanceof HotelError ? error.message : 'The booking request could not be confirmed. Please try again.'
function localDate() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

export default function OwnerBookingsPage() {
  const [filters, setFilters] = useState({ page: 1, search: '', date: '', revision: 0 })
  const [search, setSearch] = useState('')
  const [date, setDate] = useState(localDate)
  const [listing, setListing] = useState<Awaited<ReturnType<typeof listOwnerBookings>> | null>(null)
  const [signedOut, setSignedOut] = useState<boolean | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [editor, setEditor] = useState<Editor | null>(null)
  const inFlight = useRef(false)
  const exportInFlight = useRef(false)
  const kashmir = useRegisteredHotels(Boolean(editor), undefined, 'Kashmir')
  const ladakh = useRegisteredHotels(Boolean(editor), undefined, 'Ladakh')
  const jammu = useRegisteredHotels(Boolean(editor), undefined, 'Jammu')

  useEffect(() => {
    const controller = new AbortController()
    listOwnerBookings(filters.page, filters.search, filters.date, controller.signal).then(result => {
      setListing(result); setSignedOut(false); setError('')
    }).catch((failure: unknown) => {
      if (controller.signal.aborted) return
      setListing(null)
      if (failure instanceof HotelError && failure.status === 401) { setSignedOut(true); setEditor(null) }
      else setError(errorText(failure))
    }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [filters])

  function reload(page = filters.page, nextSearch = filters.search, nextDate = filters.date) {
    setLoading(true)
    setFilters(current => ({ page, search: nextSearch, date: nextDate, revision: current.revision + 1 }))
  }
  function edit(booking: OwnerBooking) {
    if (editor && !window.confirm('Discard your unsaved booking changes?')) return
    setError(''); setNotice('')
    setEditor({ ...booking, previous: booking, routes: Object.fromEntries(booking.days.map(day => [day.date, day.route])), stays: booking.stays.map(stay => ({ ...stay, key: crypto.randomUUID(), total: toRupees(stay.total), paid: toRupees(stay.paid) })), total: toRupees(booking.total), paid: toRupees(booking.paid) })
  }
  function changeStay(key: string, patch: Partial<StayEditor>) {
    setEditor(current => current ? { ...current, stays: current.stays.map(stay => stay.key === key ? { ...stay, ...patch } : stay) } : current)
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!editor || inFlight.current) return
    const dates = bookingDates(editor.startDate, editor.endDate)
    const lostRoutes = Object.entries(editor.routes).some(([day, route]) => route.trim() && !dates.includes(day))
    if (lostRoutes && !window.confirm('Changing the dates removes route entries outside the new trip. Continue?')) return
    const parsed = ownerBookingFieldsSchema.safeParse({
      reference: editor.reference, guestName: editor.guestName, phone: editor.phone, vehicle: editor.vehicle,
      startDate: editor.startDate, endDate: editor.endDate, days: dates.map(day => ({ date: day, route: editor.routes[day] ?? '' })),
      stays: editor.stays.map(({ hotel, place, checkIn, checkOut, total, paid }) => ({ hotel, place, checkIn, checkOut, total: paise(total), paid: paise(paid) })),
      total: paise(editor.total), paid: paise(editor.paid), unionIncluded: editor.unionIncluded, unionDetails: editor.unionDetails,
    })
    if (!parsed.success) { setError(parsed.error.issues.map(issue => issue.message).join(' ')); return }
    inFlight.current = true; setBusy(true); setError(''); setNotice('')
    try {
      await saveOwnerBooking(editor.id, parsed.data, editor.previous)
      setEditor(null); setNotice('Booking saved.'); reload(1)
    } catch (failure) {
      if (failure instanceof HotelError && failure.status === 401) { setSignedOut(true); setListing(null); setEditor(null) }
      else setError(errorText(failure))
    } finally { inFlight.current = false; setBusy(false) }
  }
  async function download(format: 'excel' | 'pdf', booking?: OwnerBooking) {
    if (exportInFlight.current) return
    exportInFlight.current = true; setExporting(true); setError(''); setNotice('')
    try {
      const records = await exportOwnerBookings(booking ? '' : filters.search, booking ? '' : filters.date, booking?.id)
      const { downloadBookingsExcel, downloadBookingsPdf } = await import('../services/ownerBookingExport')
      const filename = `${booking ? 'avelof-booking' : 'avelof-bookings'}-${localDate()}`
      if (format === 'excel') await downloadBookingsExcel(records, filename)
      else await downloadBookingsPdf(records, filename)
      setNotice(`Download started for ${records.length} ${records.length === 1 ? 'booking' : 'bookings'}. Keep the file private.`)
    } catch (failure) {
      if (failure instanceof HotelError && failure.status === 401) { setSignedOut(true); setListing(null); setEditor(null) }
      else setError(failure instanceof Error ? failure.message : 'The download could not be created. Please try again.')
    } finally { exportInFlight.current = false; setExporting(false) }
  }

  const dates = editor ? bookingDates(editor.startDate, editor.endDate) : []
  const hotels = [...kashmir.hotels, ...ladakh.hotels, ...jammu.hotels]
  const hotelSources = [{ region: 'Kashmir', result: kashmir }, { region: 'Ladakh', result: ladakh }, { region: 'Jammu', result: jammu }]
  return <section className="enquiry-access-page page-width guest-management owner-bookings">
    <p className="eyebrow">AVELOF owner access</p><h1>Bookings</h1>
    <AdminSectionNav current="Bookings" />
    {signedOut === null ? error ? <p role="alert" className="enquiry-error">{error} <button type="button" onClick={() => reload()}>Retry</button></p> : <p role="status">Checking owner access...</p> : signedOut ? <p>Sign in through <Link to="/admin/panel">Owner sign-in</Link> to manage bookings.</p> : <>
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
      {notice && <p role="status">{notice}</p>}
      {error && <p className="enquiry-error" role="alert">{error}</p>}
      {editor && <form className="guest-editor booking-editor" onSubmit={save}>
        <fieldset disabled={busy}>
          <h2>{editor.previous ? 'Edit booking' : 'Add booking'}</h2>
          <div className="guest-editor-fields">
            <label>Booking ID<input required maxLength={60} value={editor.reference} onChange={event => setEditor({ ...editor, reference: event.target.value })} /></label>
            <label>Guest name<input required maxLength={100} value={editor.guestName} onChange={event => setEditor({ ...editor, guestName: event.target.value })} /></label>
            <label>Guest phone<input required type="tel" inputMode="tel" maxLength={30} value={editor.phone} onChange={event => setEditor({ ...editor, phone: event.target.value })} /></label>
            <label>Vehicle<select required value={editor.vehicle} onChange={event => setEditor({ ...editor, vehicle: event.target.value })}><option value="">Choose a vehicle</option>{editor.vehicle && !rentalCars.some(car => car.name === editor.vehicle) && <option>{editor.vehicle}</option>}{rentalCars.map(car => <option key={car.id}>{car.name}</option>)}</select></label>
            <label>Start date<input required type="date" value={editor.startDate} onChange={event => setEditor({ ...editor, startDate: event.target.value })} /></label>
            <label>End date<input required type="date" min={editor.startDate || undefined} value={editor.endDate} onChange={event => setEditor({ ...editor, endDate: event.target.value })} /></label>
          </div>
          {editor.startDate && editor.endDate && !dates.length && <p role="alert" className="enquiry-error">Choose an end date on or after the start date, for a trip of at most 31 days.</p>}
          {dates.length > 0 && <><h3>Daily itinerary · {dates.length} {dates.length === 1 ? 'day' : 'days'}, {dates.length - 1} {dates.length === 2 ? 'night' : 'nights'}</h3><div className="booking-days">{dates.map((day, index) => <label key={day}>Day {index + 1} · {day}<input maxLength={300} value={editor.routes[day] ?? ''} placeholder="e.g. Srinagar to Gulmarg" onChange={event => setEditor({ ...editor, routes: { ...editor.routes, [day]: event.target.value } })} /></label>)}</div></>}
          <h3>Hotel stays</h3><p>Add one entry for each continuous stay, including its place; checkout is the departure date. Leave empty when no stay is arranged.</p>
          {hotelSources.some(({ result }) => result.error) && <p role="alert" className="enquiry-error">Some hotel options could not be loaded. You can enter a hotel name manually. {hotelSources.map(({ region, result }) => result.error ? <button key={region} type="button" onClick={result.reload}>Retry {region}</button> : null)}</p>}
          <datalist id="booking-hotel-options">{[...new Set(hotels.map(hotel => hotel.name))].sort().map(name => <option key={name} value={name} />)}</datalist>
          {editor.stays.map((stay, index) => <div key={stay.key} className="booking-stay"><div className="booking-stay-heading"><strong>Stay {index + 1}</strong><button type="button" className="text-link" onClick={() => setEditor({ ...editor, stays: editor.stays.filter(item => item.key !== stay.key) })}>Remove stay</button></div><div className="guest-editor-fields">
            <label>Hotel name<input required list="booking-hotel-options" maxLength={120} value={stay.hotel} onChange={event => changeStay(stay.key, { hotel: event.target.value })} /></label>
            <label>Hotel place (optional)<input maxLength={120} value={stay.place} placeholder="e.g. Gulmarg" onChange={event => changeStay(stay.key, { place: event.target.value })} /></label>
            <label>Check-in<input required type="date" value={stay.checkIn} onChange={event => changeStay(stay.key, { checkIn: event.target.value })} /></label>
            <label>Check-out<input required type="date" value={stay.checkOut} onChange={event => changeStay(stay.key, { checkOut: event.target.value })} /></label>
            <label>Hotel total (₹)<input required type="number" min="0" max="10000000" step="0.01" value={stay.total} onChange={event => changeStay(stay.key, { total: event.target.value })} /></label>
            <label>Advance paid to hotel (₹)<input required type="number" min="0" max="10000000" step="0.01" value={stay.paid} onChange={event => changeStay(stay.key, { paid: event.target.value })} /></label>
            <p>Hotel balance: {Number.isFinite(paise(stay.total)) && Number.isFinite(paise(stay.paid)) && paise(stay.paid) <= paise(stay.total) ? formatMoney(paise(stay.total) - paise(stay.paid)) : 'Enter valid amounts'}</p>
          </div></div>)}
          <button type="button" className="button button-outline" disabled={editor.stays.length >= 30} onClick={() => setEditor({ ...editor, stays: [...editor.stays, { key: crypto.randomUUID(), hotel: '', place: '', checkIn: '', checkOut: '', total: '', paid: '' }] })}><Plus size={16} /> Add hotel stay</button>
          <h3>Guest payments</h3><div className="guest-editor-fields"><label>Booking total (₹)<input required type="number" min="0" max="10000000" step="0.01" value={editor.total} onChange={event => setEditor({ ...editor, total: event.target.value })} /></label><label>Guest paid (₹)<input required type="number" min="0" max="10000000" step="0.01" value={editor.paid} onChange={event => setEditor({ ...editor, paid: event.target.value })} /></label><p>Guest balance: {Number.isFinite(paise(editor.total)) && Number.isFinite(paise(editor.paid)) && paise(editor.paid) <= paise(editor.total) ? formatMoney(paise(editor.total) - paise(editor.paid)) : 'Enter valid amounts'}</p></div>
          <label className="booking-checkbox"><input type="checkbox" checked={editor.unionIncluded} onChange={event => setEditor({ ...editor, unionIncluded: event.target.checked })} /> Union cabs included</label>
          <label>Union cab details (optional)<textarea maxLength={1000} rows={2} value={editor.unionDetails} onChange={event => setEditor({ ...editor, unionDetails: event.target.value })} /></label>
          <div className="guest-actions"><button className="button button-dark" type="submit"><Save size={16} /> {busy ? 'Saving...' : 'Save booking'}</button><button type="button" className="button button-outline" onClick={() => { if (window.confirm('Discard your unsaved booking changes?')) { setEditor(null); setError('') } }}>Cancel</button></div>
        </fieldset>
      </form>}
      {loading ? <p role="status">Loading bookings...</p> : listing && <><h2>{filters.date ? `Bookings on ${filters.date}` : 'All bookings'}</h2><p>{listing.total} {listing.total === 1 ? 'booking' : 'bookings'}</p><ul className="guest-list">{listing.bookings.map(booking => {
        const selectedDay = booking.days.find(day => day.date === filters.date)
        const selectedStay = booking.stays.find(stay => stay.checkIn <= filters.date && filters.date < stay.checkOut)
        const checkingOut = booking.stays.find(stay => stay.checkOut === filters.date)
        const financialStay = selectedStay ?? checkingOut
        return <li className="guest-record booking-record" key={booking.id}><div className="booking-record-heading"><div><dl className="booking-identity"><div><dt>Booking ID</dt><dd>{booking.reference}</dd></div><div><dt>Guest</dt><dd>{booking.guestName}</dd></div></dl><p>{booking.startDate} to {booking.endDate} · {booking.vehicle}</p></div><button type="button" className="button button-outline" disabled={busy} onClick={() => edit(booking)}><Pencil size={16} /> Edit</button></div>
          {filters.date && <><p><strong>Day {booking.days.findIndex(day => day.date === filters.date) + 1}:</strong> {selectedDay?.route || 'Route not entered'} · {selectedStay ? `Stay: ${hotelWithPlace(selectedStay)}` : 'No overnight stay entered'}{checkingOut ? ` · Checkout: ${hotelWithPlace(checkingOut)}` : ''}</p>
            {financialStay && <p>{hotelWithPlace(financialStay)} · Hotel total: {formatMoney(financialStay.total)} · Paid: {formatMoney(financialStay.paid)} · Balance: {formatMoney(financialStay.total - financialStay.paid)}</p>}
            <p>Guest balance: {formatMoney(booking.total - booking.paid)} · Union cabs: {booking.unionIncluded ? 'Included' : 'Not included'}</p></>}
          <details><summary>View booking details</summary><p>Phone: {booking.phone} · Union cabs: {booking.unionIncluded ? 'Included' : 'Not included'}{booking.unionDetails ? ` · ${booking.unionDetails}` : ''}</p><p>Guest total: {formatMoney(booking.total)} · Paid: {formatMoney(booking.paid)} · Balance: {formatMoney(booking.total - booking.paid)}</p><h3>Daily itinerary</h3><ol>{booking.days.map(day => <li key={day.date}>{day.date}: {day.route || 'Route not entered'}</li>)}</ol><h3>Hotel stays</h3>{booking.stays.length ? <ul>{booking.stays.map((stay, index) => <li key={`${stay.checkIn}-${index}`}>{hotelWithPlace(stay)} · {stay.checkIn} to {stay.checkOut} · Total {formatMoney(stay.total)} · Paid {formatMoney(stay.paid)} · Balance {formatMoney(stay.total - stay.paid)}</li>)}</ul> : <p>No hotel stays entered.</p>}<div className="booking-record-downloads"><button type="button" className="button button-outline" disabled={exporting} onClick={() => void download('excel', booking)}><Download size={16} /> Download booking Excel</button><button type="button" className="button button-outline" disabled={exporting} onClick={() => void download('pdf', booking)}><Download size={16} /> Download booking PDF</button></div></details>
        </li>
      })}</ul><div className="guest-pagination"><button type="button" className="button button-outline" disabled={filters.page <= 1} onClick={() => reload(filters.page - 1)}>Previous</button><span>Page {filters.page}</span><button type="button" className="button button-outline" disabled={filters.page * 25 >= listing.total} onClick={() => reload(filters.page + 1)}>Next</button></div></>}
    </>}
  </section>
}
