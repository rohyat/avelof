import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { ChevronDown, ChevronLeft, ChevronRight, Pencil, Phone, Plus, RefreshCw, Save, Search, Trash2, X } from 'lucide-react'
import { guestFieldsSchema } from '../services/guestSchema'
import type { GuestFields, GuestRecord } from '../services/guestSchema'
import { createGuest, deleteGuest, listGuests, markGuestCalled, resetGuests, updateGuest } from '../services/guestService'
import { HotelError } from '../services/hotelService'
import AdminSectionNav from '../components/AdminSectionNav'
import WhatsAppIcon from '../components/WhatsAppIcon'
import './guestManagement.css'

type Editor = { record: GuestRecord | null; id: string; name: string; phone: string; startDate: string; endDate: string; ticketsBooked: 'yes' | 'not-sure'; days: string; people: string; pricePerPerson: string; comment: string }
const emptyEditor = (): Editor => ({ record: null, id: crypto.randomUUID(), name: '', phone: '', startDate: '', endDate: '', ticketsBooked: 'not-sure', days: '', people: '', pricePerPerson: '', comment: '' })
const errorText = (error: unknown) => error instanceof HotelError ? error.message : 'The guest request could not be confirmed. Please try again.'

export default function GuestManagementPage() {
  const [listing, setListing] = useState<Awaited<ReturnType<typeof listGuests>> | null>(null)
  const [signedOut, setSignedOut] = useState<boolean | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [search, setSearch] = useState('')
  const [filters, setFilters] = useState({ page: 1, search: '', revision: 0 })
  const [editor, setEditor] = useState<Editor | null>(null)
  const [expanded, setExpanded] = useState<string[]>([])
  const inFlight = useRef(false)
  const editorFocus = useRef<'name' | 'comment' | null>(null)
  const nameInput = useRef<HTMLInputElement>(null)
  const commentInput = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    if (!editor || !editorFocus.current) return
    const target = editorFocus.current === 'comment' ? commentInput.current : nameInput.current
    editorFocus.current = null
    target?.focus({ preventScroll: true })
    target?.scrollIntoView({ block: 'center', behavior: 'auto' })
  }, [editor])

  useEffect(() => {
    const controller = new AbortController()
    listGuests(filters.page, filters.search, controller.signal).then(result => {
      setListing(result); setSignedOut(false); setError('')
    }).catch((failure: unknown) => {
      if (controller.signal.aborted) return
      setListing(null)
      if (failure instanceof HotelError && failure.status === 401) setSignedOut(true)
      else setError(errorText(failure))
    }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [filters])

  function reload(page = filters.page, nextSearch = filters.search) {
    setLoading(true)
    setFilters(current => ({ page, search: nextSearch, revision: current.revision + 1 }))
  }
  function handleError(failure: unknown) {
    if (failure instanceof HotelError && failure.status === 401) { setSignedOut(true); setListing(null); setEditor(null) }
    else setError(errorText(failure))
  }
  function edit(record: GuestRecord, focus: 'name' | 'comment' = 'name') {
    setError(''); setNotice('')
    editorFocus.current = focus
    setEditor({ record, id: record.id, name: record.name, phone: record.phone, startDate: record.startDate, endDate: record.endDate, ticketsBooked: record.ticketsBooked, days: String(record.days), people: String(record.people), pricePerPerson: String(record.pricePerPerson), comment: record.comment })
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!editor || inFlight.current) return
    if (!editor.days.trim() || !editor.people.trim() || !editor.pricePerPerson.trim()) { setError('Enter the number of days, people and price per person.'); return }
    const parsed = guestFieldsSchema.safeParse({ name: editor.name, phone: editor.phone, startDate: editor.startDate, endDate: editor.endDate, ticketsBooked: editor.ticketsBooked, days: Number(editor.days), people: Number(editor.people), pricePerPerson: Number(editor.pricePerPerson), comment: editor.comment })
    if (!parsed.success) { setError(parsed.error.issues.map(issue => issue.message).join(' ')); return }
    inFlight.current = true; setBusy(true); setError(''); setNotice('')
    try {
      if (editor.record) await updateGuest(editor.record, parsed.data)
      else await createGuest(editor.id, parsed.data)
      setEditor(null); setNotice('Guest saved.'); reload(1)
    } catch (failure) { handleError(failure) }
    finally { inFlight.current = false; setBusy(false) }
  }
  async function remove(record: GuestRecord) {
    if (inFlight.current || !window.confirm(`Permanently delete ${record.name} and their saved details? This cannot be undone.`)) return
    inFlight.current = true; setBusy(true); setError(''); setNotice('')
    try { await deleteGuest(record); setEditor(null); setNotice('Guest deleted.'); reload(listing?.guests.length === 1 && filters.page > 1 ? filters.page - 1 : filters.page) }
    catch (failure) { handleError(failure) }
    finally { inFlight.current = false; setBusy(false) }
  }
  async function reset() {
    if (inFlight.current || !window.confirm('Permanently delete ALL guest records, including records not shown in this search? This cannot be undone.')) return
    inFlight.current = true; setBusy(true); setError(''); setNotice('')
    try { await resetGuests(); setEditor(null); setSearch(''); setNotice('All guest records deleted.'); reload(1, '') }
    catch (failure) { handleError(failure) }
    finally { inFlight.current = false; setBusy(false) }
  }
  async function recordCall(record: GuestRecord) {
    try {
      const guest = await markGuestCalled(record.id)
      setListing(current => current && { ...current, guests: current.guests.map(item => item.id === guest.id ? guest : item) })
    } catch (failure) { handleError(failure) }
  }
  function change(key: keyof Pick<Editor, keyof GuestFields>, value: string) {
    setEditor(current => current ? { ...current, [key]: value } : current)
  }

  return <section className="enquiry-access-page page-width guest-management">
    <p className="eyebrow">AVELOF owner access</p><h1>Guest management</h1>
    <AdminSectionNav current="Guests" />
    {signedOut === null ? error ? <p className="enquiry-error" role="alert">{error} <button type="button" onClick={() => reload()}>Retry</button></p> : <p role="status">Checking owner access...</p> : signedOut ? <p>Sign in through <Link to="/admin/panel">Owner sign-in</Link> to manage guests.</p> : <>
      <div className="guest-toolbar">
        <form className="admin-enquiry-search" onSubmit={event => { event.preventDefault(); reload(1, search.trim()) }}><label><span className="sr-only">Search guest name or phone</span><input value={search} onChange={event => setSearch(event.target.value)} maxLength={60} placeholder="Search name or phone" /></label><button className="icon-button" type="submit" title="Search guests" aria-label="Search guests" disabled={loading}><Search size={19} /></button></form>
        <button type="button" className="icon-button" title="Refresh guests" aria-label="Refresh guests" disabled={loading} onClick={() => reload()}><RefreshCw size={18} /></button>
        <button type="button" className="button button-dark" disabled={busy} onClick={() => { setError(''); setNotice(''); editorFocus.current = 'name'; setEditor(emptyEditor()) }}><Plus size={16} /> Add guest</button>
        <button type="button" className="button admin-record-delete" disabled={busy || loading || !listing} onClick={() => void reset()}><Trash2 size={16} /> Reset all</button>
      </div>
      {error && !editor && <p className="enquiry-error" role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {editor && <form className="guest-editor" onSubmit={save}>
        <fieldset disabled={busy}>
        <h2>{editor.record ? `Edit ${editor.record.name}` : 'Add guest'}</h2>
        <div className="guest-editor-fields">
          <label className="guest-editor-name">Name<input ref={nameInput} value={editor.name} onChange={event => change('name', event.target.value)} maxLength={60} required /></label>
          <label className="guest-editor-phone">Phone<input type="tel" value={editor.phone} onChange={event => change('phone', event.target.value)} maxLength={30} autoComplete="tel" placeholder="+91 98765 43210 or 98765 43210" required /></label>
          <label className="guest-editor-date">Start date<input type="date" value={editor.startDate} onChange={event => change('startDate', event.target.value)} /></label>
          <label className="guest-editor-date">End date<input type="date" min={editor.startDate || undefined} value={editor.endDate} onChange={event => change('endDate', event.target.value)} /></label>
          <label>Tickets booked<select value={editor.ticketsBooked} onChange={event => change('ticketsBooked', event.target.value === 'yes' ? 'yes' : 'not-sure')}><option value="yes">Yes</option><option value="not-sure">Not sure</option></select></label>
          <label>Days<input type="number" min="2" max="15" value={editor.days} onChange={event => change('days', event.target.value)} required /></label>
          <label>People<input type="number" min="1" max="100" value={editor.people} onChange={event => change('people', event.target.value)} required /></label>
          <label className="guest-editor-price">Price per person (INR)<input type="number" min="0" max="10000000" step="0.01" value={editor.pricePerPerson} onChange={event => change('pricePerPerson', event.target.value)} required /></label>
          <label className="guest-comment-field">Latest comment<textarea ref={commentInput} value={editor.comment} onChange={event => change('comment', event.target.value)} maxLength={1000} rows={3} /></label>
        </div>
        {error && <p className="enquiry-error" role="alert">{error}</p>}
        <div className="guest-actions"><button className="button button-dark" type="submit" disabled={busy}><Save size={16} /> {busy ? 'Saving...' : 'Save guest'}</button><button type="button" className="button button-outline" disabled={busy} onClick={() => setEditor(null)}><X size={16} /> Cancel</button></div>
        </fieldset>
      </form>}
      {loading ? <p role="status">Loading guests...</p> : listing && <>
        <p>{listing.total} {listing.total === 1 ? 'guest' : 'guests'}</p>
        {listing.guests.length ? <ul className="guest-list">{listing.guests.map(record => {
          const isExpanded = expanded.includes(record.id)
          return <li className="guest-record" key={record.id}>
            <div className="guest-summary"><strong className="guest-name">{record.name}</strong><div className="guest-contact"><span className="guest-contact-actions"><a className="guest-phone" href={`tel:+91${record.phone}`} aria-label={`Call ${record.phone}`} onClick={() => void recordCall(record)}><Phone size={15} aria-hidden="true" /> {record.phone}</a><a className="guest-whatsapp" href={`https://wa.me/91${record.phone}`} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp ${record.name} on ${record.phone}`} title="WhatsApp"><WhatsAppIcon size={20} /></a></span><span className="guest-last-called">{record.lastCalledAt ? `Last called ${new Date(record.lastCalledAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}` : 'Not called yet'}</span></div><button type="button" className="guest-expand" aria-label={`${isExpanded ? 'View less' : 'View more'} details for ${record.name}`} aria-expanded={isExpanded} aria-controls={`guest-details-${record.id}`} onClick={() => setExpanded(current => current.includes(record.id) ? current.filter(id => id !== record.id) : [...current, record.id])}>{isExpanded ? 'View less' : 'View more'} <ChevronDown size={16} aria-hidden="true" /></button></div>
            <div className="guest-details" id={`guest-details-${record.id}`} hidden={!isExpanded}>
              <dl className="guest-details-grid"><div><dt>Start date</dt><dd>{record.startDate || 'Not set'}</dd></div><div><dt>End date</dt><dd>{record.endDate || 'Not set'}</dd></div><div><dt>Tickets booked</dt><dd>{record.ticketsBooked === 'yes' ? 'Yes' : 'Not sure'}</dd></div><div><dt>Days</dt><dd>{record.days}</dd></div><div><dt>People</dt><dd>{record.people}</dd></div><div><dt>Price per person</dt><dd>₹{record.pricePerPerson.toLocaleString('en-IN')}</dd></div><div><dt>Updated</dt><dd>{new Date(record.updatedAt).toLocaleDateString('en-IN')}</dd></div></dl>
              <div className="guest-comment"><strong>Latest comment</strong><div className="guest-note"><span>{record.comment || '—'}</span><button type="button" className="guest-note-edit" title={`Edit comment for ${record.name}`} aria-label={`Edit comment for ${record.name}`} disabled={busy} onClick={() => edit(record, 'comment')}><Pencil size={14} aria-hidden="true" /> Edit comment</button></div></div>
              <div className="guest-actions"><button type="button" className="icon-button" title={`Edit ${record.name}`} aria-label={`Edit ${record.name}`} disabled={busy} onClick={() => edit(record)}><Pencil size={17} /></button><button type="button" className="icon-button" title={`Delete ${record.name}`} aria-label={`Delete ${record.name}`} disabled={busy} onClick={() => void remove(record)}><Trash2 size={17} /></button></div>
            </div>
          </li>
        })}</ul> : <p>No guests found.</p>}
        <div className="guest-pagination"><button type="button" className="icon-button" title="Previous page" aria-label="Previous page" disabled={filters.page <= 1} onClick={() => reload(filters.page - 1)}><ChevronLeft size={18} /></button><span>Page {listing.page}</span><button type="button" className="icon-button" title="Next page" aria-label="Next page" disabled={filters.page * listing.pageSize >= listing.total} onClick={() => reload(filters.page + 1)}><ChevronRight size={18} /></button></div>
      </>}
    </>}
  </section>
}