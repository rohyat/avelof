import { z } from 'zod'
import { accessConfigured, adminCookie, allowAccessAttempt, bookingUnlockCookie, createBookingUnlock, createUnlock, unlockCookie, correctAdminUsername, createAdminSession, equalHashes, hashText, isAdmin, phoneCandidates, privateReply, sameOrigin, validAdminHash, verifyAdminPassword } from '../_lib/enquiryAccess.ts'
import type { AccessEnv } from '../_lib/enquiryAccess.ts'
import { indianPhoneNumber } from '../../src/services/phoneNumbers.ts'
import { localTripPreferences } from '../../src/data/localTrips.ts'
import { ladakhEnquiryPreferences, ladakhPackages } from '../../src/data/ladakh.ts'
import { requestedBooking } from '../../src/services/bookingDetails.ts'
import { hotelDetailsSchema } from '../../src/services/hotelSchema.ts'
import { driverDetailsSchema } from '../../src/services/driverSchema.ts'
import { driverVehicleOptions } from '../../src/data/driverRegistration.ts'
import { rentalCars, tourPackages } from '../../src/data/catalog.ts'
import type { BookingKind } from '../../src/types.ts'
import { matchingTotpCounter, validTotpSecret } from '../_lib/adminTotp.ts'
import { changeCredential, effectiveBookingsHash, effectivePasswordHash, normalizeUsername, storedCredential, usernameMatches } from '../_lib/ownerCredentials.ts'

const referencePattern = /^AVELOF_(DLX|CLS|PRM|CSTM|HTL|CAB|INQ)_[1-9]\d{4,}$/
const bookingStatus = z.enum(['received', 'booked', 'running', 'completed'])
const actionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('booking-summary'), reference: z.string().regex(referencePattern) }).strict(),
  z.object({ action: z.literal('booking-search'), identifier: z.string().trim().min(7).max(40) }).strict(),
  z.object({ action: z.literal('lookup'), reference: z.string().regex(referencePattern), accessCode: z.string().regex(/^[a-f0-9]{64}$/) }).strict(),
  z.object({ action: z.literal('admin-login'), username: z.string().trim().min(7).max(25), code: z.string().min(1).max(256), authenticatorCode: z.string().regex(/^\d{6}$/).optional() }).strict(),
  z.object({ action: z.literal('admin-status'), reference: z.string().regex(referencePattern), status: bookingStatus, version: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER) }).strict(),
  z.object({ action: z.literal('admin-delete'), reference: z.string().regex(referencePattern), version: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER) }).strict(),
  z.object({ action: z.literal('bookings-unlock'), code: z.string().min(1).max(256), authenticatorCode: z.string().regex(/^\d{6}$/).optional() }).strict(),
  z.object({ action: z.literal('pdf-unlock'), code: z.string().min(1).max(256), authenticatorCode: z.string().regex(/^\d{6}$/).optional() }).strict(),
  z.object({ action: z.literal('credential-change'), target: z.enum(['username', 'password', 'bookings', 'pdf']), current: z.string().max(256), next: z.string().min(1).max(256) }).strict(),
  z.object({ action: z.literal('logout') }).strict(),
])
const listSchema = z.object({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  status: z.union([z.literal(''), bookingStatus]).default(''),
  reference: z.string().max(40).regex(/^[A-Z0-9_]*$/).default(''),
}).strict()

interface EnquiryRow {
  public_reference: string
  kind: BookingKind
  booking_status: 'received' | 'booked' | 'running' | 'completed'
  booking_status_version: number
  booking_status_updated_at: string | null
  created_at: string
  fields_json: string
  access_code_hash?: string | null
}

const enquiryColumns = 'public_reference, kind, booking_status, booking_status_version, booking_status_updated_at, created_at, fields_json'

function maskedName(value: string) {
  return value.trim().split(/\s+/).map((part, partIndex) => {
    const letters = Array.from(part)
    if (letters.length <= 2) return `${letters[0] ?? '*'}*`
    const secondVisible = partIndex === 0 ? letters.length - 2 : letters.length - 1
    return letters.map((letter, index) => index === 0 || index === secondVisible ? letter : '*').join('')
  }).join(' ')
}

function maskedPhone(value: string) {
  const digits = indianPhoneNumber(value) || value.replace(/\D/g, '')
  return digits.length > 3 ? `${digits[0]}${'*'.repeat(digits.length - 3)}${digits.slice(-2)}` : '***'
}

function summary(row: EnquiryRow, maskContacts = false) {
  const fields: Record<string, string> = Object.fromEntries(Object.entries(JSON.parse(row.fields_json) as Record<string, unknown>).filter((entry): entry is [string, string] => typeof entry[1] === 'string'))
  if (maskContacts) {
    fields.fullName = maskedName(fields.fullName ?? '')
    fields.phoneNumber = maskedPhone(fields.phoneNumber ?? '')
  }
  return { reference: row.public_reference, kind: row.kind, status: row.booking_status, statusVersion: row.booking_status_version, statusUpdatedAt: row.booking_status_updated_at, createdAt: row.created_at, fields }
}

async function publicSummary(row: EnquiryRow, database: D1Database) {
  const fields: unknown = JSON.parse(row.fields_json)
  const source = fields && typeof fields === 'object' ? fields as Record<string, unknown> : {}
  const selected: Record<string, string> = {}
  if (!selected.preferredStay && typeof source.preferredStay === 'string') {
    const match = /\((AVELOF_(?:(?:HTL|HB)_[0-9]{5,10}[A-Z]{3}|HTL_[A-F0-9]{32}))\)$/.exec(source.preferredStay)
    if (match) {
      const hotel = await database.prepare("SELECT details_json FROM hotel_registrations WHERE (hotel_id = ? OR id = (SELECT registration_id FROM hotel_reference_numbers WHERE legacy_hotel_id = ?)) AND status = 'approved'").bind(match[1], match[1]).first<{ details_json: string }>()
      if (hotel) {
        const details = hotelDetailsSchema.parse(JSON.parse(hotel.details_json))
        const name = `${details.name} (${match[1]})`
        if (source.preferredStay === name) selected.preferredStay = name
      }
    }
  }
  if (typeof source.carRental === 'string' && rentalCars.some((car) => car.name === source.carRental)) selected.carRental = source.carRental
  if (!selected.carRental && typeof source.carRental === 'string') {
    const match = /\((AVELOF-DRV-[0-9]{5,10}|AVELOF_DRV_[A-F0-9]{32})\)$/.exec(source.carRental)
    if (match) {
      const driver = await database.prepare("SELECT driver_registrations.details_json FROM driver_registrations LEFT JOIN driver_reference_numbers ON driver_reference_numbers.registration_id = driver_registrations.id WHERE (driver_registrations.driver_id = ? OR driver_reference_numbers.legacy_driver_id = ?) AND driver_registrations.status = 'approved'").bind(match[1], match[1]).first<{ details_json: string }>()
      if (driver) {
        const details = driverDetailsSchema.parse(JSON.parse(driver.details_json))
        const vehicle = driverVehicleOptions.find(({ id }) => id === details.vehicleId)
        const name = vehicle ? `${vehicle.label} (${match[1]})` : ''
        if (source.carRental === name) selected.carRental = name
      }
    }
  }
  if (typeof source.packagePreference === 'string' && (tourPackages.some((item) => item.name === source.packagePreference) || ['Deluxe', 'Custom package', 'Stay or car only', ...localTripPreferences].includes(source.packagePreference))) selected.packagePreference = source.packagePreference
  if (source.region === 'Ladakh') {
    const choices: readonly string[] = [...Object.values(ladakhEnquiryPreferences), ...ladakhPackages.map(({ name }) => name)]
    if (typeof source.packagePreference === 'string' && choices.includes(source.packagePreference)) selected.packagePreference = source.packagePreference
    if (source.carRental === ladakhEnquiryPreferences.car) selected.carRental = ladakhEnquiryPreferences.car
  }
  if (row.kind === 'package' && (source.packagePreference === 'Custom package' || typeof source.placesToVisit === 'string' && source.placesToVisit.trim())) selected.packagePreference = 'Custom package'
  for (const key of ['checkInDate', 'checkOutDate', 'startDate', 'endDate', 'arrivalDate', 'departureDate']) {
    const value = z.iso.date().safeParse(source[key])
    if (value.success) selected[key] = value.data
  }
  return {
    reference: row.public_reference,
    kind: row.kind,
    status: row.booking_status,
    maskedName: maskedName(typeof source.fullName === 'string' ? source.fullName : ''),
    maskedPhone: maskedPhone(typeof source.phoneNumber === 'string' ? source.phoneNumber : ''),
    bookingDetails: requestedBooking(row.kind, selected),
  }
}

async function readBody(request: Request) {
  const reader = request.body?.getReader()
  if (!reader) return ''
  const decoder = new TextDecoder()
  let text = ''
  let bytes = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) return text + decoder.decode()
    bytes += value.byteLength
    if (bytes > 8192) {
      await reader.cancel()
      return null
    }
    text += decoder.decode(value, { stream: true })
  }
}

async function consumeAuthenticatorCode(database: D1Database, secret: string, code: string) {
  const counter = await matchingTotpCounter(secret, code)
  if (counter === null) return 'Invalid or expired authenticator code. Use the current code from your app.'
  const credentialHash = await hashText(`admin-totp:${secret}`)
  const consumed = await database.prepare('INSERT INTO admin_totp_counters (credential_hash, last_counter) VALUES (?, ?) ON CONFLICT (credential_hash) DO UPDATE SET last_counter = excluded.last_counter WHERE admin_totp_counters.last_counter < excluded.last_counter RETURNING last_counter')
    .bind(credentialHash, counter).first<{ last_counter: number }>()
  return consumed ? null : 'This authenticator code was already used. Wait for the next code in your app.'
}

export const onRequest: PagesFunction<AccessEnv> = async ({ request, env }) => {
  const url = new URL(request.url)
  if (url.protocol !== 'https:' && url.hostname !== 'localhost' && url.hostname !== '127.0.0.1') return privateReply({ error: 'HTTPS required.' }, 403)
  if (!['GET', 'POST'].includes(request.method)) return privateReply({ error: 'Method not allowed.' }, 405, { Allow: 'GET, POST' })
  if (request.headers.get('Sec-Fetch-Site') === 'cross-site' || (request.method === 'POST' && !sameOrigin(request))) return privateReply({ error: 'Origin not allowed.' }, 403)
  if (!env.DB || !accessConfigured(env)) return privateReply({ error: 'Enquiry access is not available. Please contact AVELOF.' }, 503)
  try {
    if (request.method === 'GET') {
      if (!await isAdmin(request, env)) return privateReply({ error: 'Please sign in.' }, 401)
      const parsed = listSchema.safeParse(Object.fromEntries(url.searchParams))
      if (!parsed.success) return privateReply({ error: 'Invalid enquiry filter.' }, 400)
      const { page, status, reference } = parsed.data
      const where = "WHERE (? = '' OR booking_status = ?) AND (? = '' OR public_reference = ?)"
      const total = await env.DB.prepare(`SELECT count(*) AS total FROM enquiries ${where}`).bind(status, status, reference, reference).first<{ total: number }>()
      const result = await env.DB.prepare(`SELECT ${enquiryColumns} FROM enquiries ${where} ORDER BY created_at DESC, public_reference DESC LIMIT 25 OFFSET ?`).bind(status, status, reference, reference, (page - 1) * 25).all<EnquiryRow>()
      return privateReply({ enquiries: result.results.map((row) => summary(row)), total: total?.total ?? 0, page, pageSize: 25 })
    }
    if (request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json') return privateReply({ error: 'JSON required.' }, 415)
    if (Number(request.headers.get('Content-Length')) > 8192) return privateReply({ error: 'Request too large.' }, 413)
    const body = await readBody(request)
    if (body === null) return privateReply({ error: 'Request too large.' }, 413)
    let input: unknown
    try { input = JSON.parse(body) } catch { return privateReply({ error: 'Invalid request.' }, 400) }
    const parsed = actionSchema.safeParse(input)
    if (!parsed.success) return privateReply({ error: 'Check the submitted details and try again.' }, 400)
    const action = parsed.data
    if (action.action === 'logout') return privateReply({ signedOut: true }, 200, { 'Set-Cookie': adminCookie(request, '', true) })
    if (action.action === 'admin-status') {
      if (!await isAdmin(request, env)) return privateReply({ error: 'Please sign in.' }, 401)
      const updated = await env.DB.prepare(`UPDATE enquiries SET booking_status = ?, booking_status_version = booking_status_version + 1, booking_status_updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE public_reference = ? AND booking_status_version = ? RETURNING ${enquiryColumns}`)
        .bind(action.status, action.reference, action.version).first<EnquiryRow>()
      if (!updated) return privateReply({ error: 'This enquiry changed or is no longer available. Refresh before updating it.' }, 409)
      return privateReply({ enquiry: summary(updated) })
    }
    if (action.action === 'admin-delete') {
      if (!await isAdmin(request, env)) return privateReply({ error: 'Please sign in.' }, 401)
      const deleted = await env.DB.prepare('DELETE FROM enquiries WHERE public_reference = ? AND booking_status_version = ? RETURNING public_reference')
        .bind(action.reference, action.version).first<{ public_reference: string }>()
      if (!deleted) return privateReply({ error: 'This enquiry changed or is no longer available. Refresh before deleting it.' }, 409)
      return privateReply({ deleted: true, reference: deleted.public_reference })
    }
    if (action.action === 'credential-change') {
      if (!await isAdmin(request, env)) return privateReply({ error: 'Please sign in.' }, 401)
      if (!await allowAccessAttempt(request, env.DB, 'credential-change', 10)) return privateReply({ error: 'Too many attempts. Please try again in ten minutes.' }, 429, { 'Retry-After': '600' })
      const currentHash = action.target === 'bookings' ? await effectiveBookingsHash(env) : action.target === 'pdf' ? (await storedCredential(env.DB, 'pdf')) ?? '' : await effectivePasswordHash(env)
      if (currentHash && !await verifyAdminPassword(action.current, currentHash)) return privateReply({ error: 'The existing code is incorrect.' }, 401)
      const value = action.target === 'username' ? normalizeUsername(action.next) : action.next
      const minimum = action.target === 'username' ? 7 : action.target === 'password' ? 14 : 6
      const maximum = action.target === 'username' ? 25 : 128
      const lengthOk = value.length >= minimum && value.length <= maximum
      if (!lengthOk) return privateReply({ error: `New ${action.target === 'username' ? 'username' : 'value'} must be ${minimum} to ${maximum} characters.` }, 400)
      await changeCredential(env.DB, action.target, value)
      const endsSession = action.target === 'username' || action.target === 'password'
      return privateReply({ changed: action.target, signedOut: endsSession }, 200, endsSession ? { 'Set-Cookie': adminCookie(request, '', true) } : {})
    }
    const scope = action.action === 'booking-search' ? referencePattern.test(action.identifier.toUpperCase()) ? 'booking-summary' : 'phone-summary' : action.action
    if (!await allowAccessAttempt(request, env.DB, scope, scope === 'booking-summary' ? 60 : 10)) return privateReply({ error: 'Too many attempts. Please try again in ten minutes.' }, 429, { 'Retry-After': '600' })
    if (action.action === 'admin-login') {
      if (!validAdminHash(await effectivePasswordHash(env))) return privateReply({ error: 'Admin sign-in is unavailable.' }, 503)
      if (env.ENQUIRY_ADMIN_TOTP_SECRET !== undefined && !validTotpSecret(env.ENQUIRY_ADMIN_TOTP_SECRET)) {
        console.error('Admin authenticator configuration is invalid.')
        return privateReply({ error: 'Admin authenticator setup is unavailable. Contact the site owner.' }, 503)
      }
      const passwordMatches = await verifyAdminPassword(action.code, await effectivePasswordHash(env))
      if (!await usernameMatches(env, action.username, correctAdminUsername) || !passwordMatches) return privateReply({ error: 'Invalid admin credentials.' }, 401)
      if (env.ENQUIRY_ADMIN_TOTP_SECRET !== undefined) {
        if (!action.authenticatorCode) return privateReply({ requiresAuthenticator: true })
        const failure = await consumeAuthenticatorCode(env.DB, env.ENQUIRY_ADMIN_TOTP_SECRET, action.authenticatorCode)
        if (failure) return privateReply({ error: failure }, 401)
      }
      return privateReply({ signedIn: true }, 200, { 'Set-Cookie': adminCookie(request, await createAdminSession(env)) })
    }
    if (action.action === 'bookings-unlock') {
      if (!await isAdmin(request, env)) return privateReply({ error: 'Please sign in.' }, 401)
      const bookingsHash = await effectiveBookingsHash(env)
      if (!validAdminHash(bookingsHash)) return privateReply({ error: 'Bookings access is not set up yet.' }, 503)
      if (!await verifyAdminPassword(action.code, bookingsHash)) return privateReply({ error: 'Incorrect bookings code.' }, 401)
      if (env.ENQUIRY_ADMIN_TOTP_SECRET !== undefined) {
        if (!action.authenticatorCode) return privateReply({ requiresAuthenticator: true })
        const failure = await consumeAuthenticatorCode(env.DB, env.ENQUIRY_ADMIN_TOTP_SECRET, action.authenticatorCode)
        if (failure) return privateReply({ error: failure }, 401)
      }
      return privateReply({ unlocked: true }, 200, { 'Set-Cookie': bookingUnlockCookie(request, await createBookingUnlock(env)) })
    }
    if (action.action === 'pdf-unlock') {
      if (!await isAdmin(request, env)) return privateReply({ error: 'Please sign in.' }, 401)
      const pdfHash = (await storedCredential(env.DB, 'pdf')) ?? ''
      if (!validAdminHash(pdfHash)) return privateReply({ error: 'PDF access is not set up yet.' }, 503)
      if (!await verifyAdminPassword(action.code, pdfHash)) return privateReply({ error: 'Incorrect PDF code.' }, 401)
      if (env.ENQUIRY_ADMIN_TOTP_SECRET !== undefined) {
        if (!action.authenticatorCode) return privateReply({ requiresAuthenticator: true })
        const failure = await consumeAuthenticatorCode(env.DB, env.ENQUIRY_ADMIN_TOTP_SECRET, action.authenticatorCode)
        if (failure) return privateReply({ error: failure }, 401)
      }
      return privateReply({ unlocked: true }, 200, { 'Set-Cookie': unlockCookie(request, 'pdf', await createUnlock(env, 'pdf')) })
    }
    if (action.action === 'booking-search') {
      const reference = action.identifier.toUpperCase()
      if (referencePattern.test(reference)) {
        const row = await env.DB.prepare(`SELECT ${enquiryColumns} FROM enquiries WHERE public_reference = ?`).bind(reference).first<EnquiryRow>()
        if (!row) return privateReply({ error: 'No matching booking requests.' }, 404)
        return privateReply({ bookings: [await publicSummary(row, env.DB)] })
      }
      const candidates = phoneCandidates(action.identifier)
      if (!candidates.length) return privateReply({ error: 'Enter a valid booking ID or phone number.' }, 400)
      const result = await env.DB.prepare(`SELECT ${enquiryColumns} FROM enquiries WHERE phone_lookup IN (?, ?) ORDER BY created_at DESC, public_reference DESC LIMIT 25`).bind(candidates[0], candidates[1]).all<EnquiryRow>()
      if (!result.results.length) return privateReply({ error: 'No matching booking requests.' }, 404)
      return privateReply({ bookings: await Promise.all(result.results.map((row) => publicSummary(row, env.DB!))) })
    }
    const row = await env.DB.prepare(`SELECT ${enquiryColumns}, access_code_hash FROM enquiries WHERE public_reference = ?`).bind(action.reference).first<EnquiryRow>()
    if (action.action === 'booking-summary') {
      if (!row) return privateReply({ error: 'No matching enquiry. Check your booking ID.' }, 404)
      return privateReply({ booking: await publicSummary(row, env.DB) })
    }
    const suppliedHash = await hashText(action.accessCode)
    if (!row?.access_code_hash || !equalHashes(suppliedHash, row.access_code_hash)) return privateReply({ error: 'No matching enquiry. Check the ID and private code.' }, 404)
    return privateReply({ enquiry: summary(row, true) })
  } catch {
    console.error('Enquiry access request failed.')
    return privateReply({ error: 'Enquiries are temporarily unavailable. Please try again.' }, 503)
  }
}