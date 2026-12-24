import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import AdminSectionNav from '../components/AdminSectionNav'
import { EnquiryAccessError, changeOwnerCredential, loadAdminEnquiries, signInAdmin, type OwnerCredentialTarget } from '../services/enquiryAccessService'
import './adminSetup.css'

type Status = 'checking' | 'signed-out' | 'signed-in'

const forms: { target: OwnerCredentialTarget; title: string; currentLabel: string; nextLabel: string; help: string; min: number; max: number }[] = [
  { target: 'username', title: 'Admin username', currentLabel: 'Current admin password', nextLabel: 'New username', help: 'Username: 7 to 25 characters. Changing it signs out all sessions.', min: 7, max: 25 },
  { target: 'password', title: 'Admin password', currentLabel: 'Current admin password', nextLabel: 'New admin password', help: 'Password: 14 to 128 characters. Changing it signs out all sessions.', min: 14, max: 128 },
  { target: 'bookings', title: 'Bookings code', currentLabel: 'Current bookings code', nextLabel: 'New bookings code', help: 'Bookings code: 6 to 128 characters. Locks the bookings page again.', min: 6, max: 128 },
  { target: 'pdf', title: 'PDF code', currentLabel: 'Current PDF code', nextLabel: 'New PDF code', help: 'PDF code: 6 to 128 characters. Required before any PDF download.', min: 6, max: 128 },
]

export default function AdminSetupPage() {
  const [status, setStatus] = useState<Status>('checking')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [signInError, setSignInError] = useState('')
  const [signingIn, setSigningIn] = useState(false)
  const [notice, setNotice] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    loadAdminEnquiries({ page: 1, status: '', reference: '' }, controller.signal)
      .then(() => setStatus('signed-in'))
      .catch((error: unknown) => {
        if (controller.signal.aborted) return
        setStatus('signed-out')
        if (!(error instanceof EnquiryAccessError) || error.status !== 401) setSignInError('Could not check sign-in. Please try again.')
      })
    return () => controller.abort()
  }, [])

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSigningIn(true)
    setSignInError('')
    try {
      await signInAdmin(username.trim(), password)
      setPassword('')
      setStatus('signed-in')
    } catch (error) {
      setSignInError(error instanceof EnquiryAccessError ? error.message : 'Sign-in failed. Please try again.')
    } finally {
      setSigningIn(false)
    }
  }

  return <section className="section admin-setup-page">
    <AdminSectionNav current="Setup" />
    <h1>Owner setup</h1>
    {status === 'checking' && <p role="status">Checking owner access...</p>}
    {status === 'signed-out' && <form className="guest-editor booking-unlock" onSubmit={signIn}>
      <h2>Sign in to change settings</h2>
      <p>Sign in with your admin username and password. Settings can only be changed after this check.</p>
      <label>Admin username<input type="text" autoComplete="username" required minLength={7} maxLength={25} value={username} onChange={(event) => setUsername(event.target.value)} /></label>
      <label>Admin password<input type="password" autoComplete="current-password" required minLength={1} maxLength={256} value={password} onChange={(event) => setPassword(event.target.value)} /></label>
      {signInError && <p role="alert" className="enquiry-error">{signInError}</p>}
      <button type="submit" className="button" disabled={signingIn}>{signingIn ? 'Signing in...' : 'Sign in'}</button>
      <p><Link to="/admin/panel">Back to owner sign-in</Link></p>
    </form>}
    {status === 'signed-in' && <>
      {notice && <p role="status">{notice}</p>}
      {forms.map(({ min, max, ...item }) => <CredentialForm key={item.target} {...item} min={min} max={max} onChanged={(message, signedOut) => {
        setNotice(message)
        if (signedOut) setStatus('signed-out')
      }} />)}
    </>}
  </section>
}

function CredentialForm({ target, title, currentLabel, nextLabel, help, min, max, onChanged }: { target: OwnerCredentialTarget; title: string; currentLabel: string; nextLabel: string; help: string; min: number; max: number; onChanged: (message: string, signedOut: boolean) => void }) {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    if (next !== confirm) return setError('The new values do not match.')
    setSaving(true)
    try {
      const result = await changeOwnerCredential(target, current, next)
      setCurrent('')
      setNext('')
      setConfirm('')
      onChanged(result.signedOut ? `${title} changed. Sign in again with the new details.` : `${title} changed.`, result.signedOut)
    } catch (caught) {
      setError(caught instanceof EnquiryAccessError ? caught.message : 'Could not save. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  return <form className="guest-editor" onSubmit={save} aria-label={title}>
    <h2>{title}</h2>
    <p>{help}</p>
    <label>{currentLabel}<input type="password" autoComplete="off" required={target === 'username' || target === 'password'} placeholder={target === 'username' || target === 'password' ? undefined : 'Leave blank if not set yet'} maxLength={256} value={current} onChange={(event) => setCurrent(event.target.value)} /></label>
    <label>{nextLabel}<input type="password" autoComplete="new-password" required minLength={min} maxLength={max} value={next} onChange={(event) => setNext(event.target.value)} /></label>
    <label>Confirm new value<input type="password" autoComplete="new-password" required minLength={min} maxLength={max} value={confirm} onChange={(event) => setConfirm(event.target.value)} /></label>
    {error && <p role="alert" className="enquiry-error">{error}</p>}
    <button type="submit" className="button" disabled={saving}>{saving ? 'Saving...' : `Change ${title.toLowerCase()}`}</button>
  </form>
}
