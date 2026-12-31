import { readFileSync, readdirSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import assert from 'node:assert/strict'
import { pbkdf2Sync } from 'node:crypto'
import { createECDH, randomBytes } from 'node:crypto'
import { business } from '../../src/config.ts'
import { test } from 'node:test'
import { onRequest } from './enquiries.ts'
import { onRequest as onAccessRequest } from './enquiry-access.ts'
import { onRequest as onReviewRequest } from './reviews.ts'
import { onRequest as onPushRequest } from './push.ts'
import { onRequest as onHotelRequest } from './hotels.ts'
import { onRequest as onPricingRequest } from './pricing.ts'
import { onRequest as onGuestsRequest } from './guests.ts'
import { onRequest as onDriverRequest } from './drivers.ts'
import { onRequest as onDriverImageRequest } from './driver-images/[id]/[index].ts'
import { driverAccessCode, maskedDriverLicence, maskedDriverPhone } from '../_lib/driverRegistration.ts'
import { onRequest as onHotelStatusRequest } from './hotel-status.ts'
import { onRequest as onHotelUpdateRequest } from './hotel-update.ts'
import { onRequest as onPartnerPhotosRequest } from './partner-photos.ts'
import { onRequest as onHotelImageRequest } from './hotel-images/[id]/[index].ts'
import { customerHotelRate, hotelAccessCode, registrationPhotoBytes, validHotelJpeg } from '../_lib/hotelRegistration.ts'
import { discountedHotelPackagePrice, discountedHotelRoomPrice, packagePriceForNights } from '../../src/services/pricing.ts'
import { hotelDateValue, hotelRoomPriceForDate, hotelStayPrice } from '../../src/services/hotelPricing.ts'
import { hotelCategories, legacyHotelCategories, hotelPhotoLimit, hotelUploadLimit } from '../../src/data/hotelRegistration.ts'
import { rentalCars, tourPackages } from '../../src/data/catalog.ts'
import { queueOwnerPush } from '../_lib/pushNotifications.ts'
import { adminCookie, correctAdminUsername, createAdminSession, customerAccessCode, hashText, isAdmin, phoneCandidates, verifyAdminPassword } from '../_lib/enquiryAccess.ts'
import { matchingTotpCounter, totpCode, validTotpSecret } from '../_lib/adminTotp.ts'
import { indianPhoneNumber } from '../../src/services/phoneNumbers.ts'
import { hotelSubmissionSchema, hotelModerationSchema } from '../../src/services/hotelSchema.ts'
import { businessSubmissionSchema } from '../../src/services/businessSchema.ts'
import { requestedBooking } from '../../src/services/bookingDetails.ts'
import { buildOwnerReviewImport } from '../../scripts/import-owner-reviews.mjs'
import { ownerGuestReviewMonths, ownerProvidedGuestReviews } from '../../src/data/catalog.ts'

function database(beforeMigration) {
  const sqlite = new DatabaseSync(':memory:')
  sqlite.exec('PRAGMA foreign_keys = ON')
  const migrations = new URL('../../migrations/', import.meta.url)
  for (const migration of readdirSync(migrations).filter((name) => name.endsWith('.sql') && (!beforeMigration || name < beforeMigration)).sort()) {
    sqlite.exec(readFileSync(new URL(migration, migrations), 'utf8'))
  }
  return {
    sqlite,
    prepare(sql) {
      return {
        bind(...values) {
          return {
            async first() { return sqlite.prepare(sql).get(...values) ?? null },
            async run() { const result = sqlite.prepare(sql).run(...values); return { meta: { changes: Number(result.changes) } } },
            async all() { return { results: sqlite.prepare(sql).all(...values) } },
          }
        },
      }
    },
  }
}

test('guest management is private, validates and persists only follow-up details', async () => {
  const DB = database()
  try {
    const env = { DB, ENQUIRY_ACCESS_SECRET: 'test-secret-with-more-than-thirty-two-characters', ENQUIRY_ADMIN_CODE_HASH: await hashText('123456789012345678901234567890123456789012345678') }
    const token = await createAdminSession(env)
    const request = (method, body, { authenticated = true, origin = 'https://avelof.test' } = {}) => onGuestsRequest({ env, request: new Request('https://avelof.test/api/guests', { method, headers: { Origin: origin, 'Content-Type': 'application/json', ...(authenticated ? { Cookie: `__Host-avelof_admin=${token}` } : {}) }, body: JSON.stringify(body) }) })
    const input = { action: 'create', id: crypto.randomUUID(), name: 'Test guest', phone: '\u2066+91 98765\u201143210\u2069', startDate: '2027-01-15', endDate: '', ticketsBooked: 'not-sure', days: 5, people: 4, pricePerPerson: 8000, comment: 'Shared the package' }
    assert.equal((await request('POST', input, { authenticated: false })).status, 401)
    assert.equal((await request('POST', input, { origin: 'https://elsewhere.test' })).status, 403)
    assert.equal((await onGuestsRequest({ env, request: new Request('http://avelof.test/api/guests', { method: 'POST', headers: { Origin: 'http://avelof.test', 'Content-Type': 'application/json' }, body: JSON.stringify(input) }) })).status, 403)
    for (const change of [{ phone: '123' }, { pricePerPerson: -1 }, { days: 100 }, { name: '' }, { pdf: 'unexpected' }]) assert.equal((await request('POST', { ...input, ...change })).status, 400)
    const created = await request('POST', input)
    assert.equal(created.status, 201)
    assert.equal(created.headers.get('Cache-Control'), 'private, no-store')
    const guest = (await created.json()).guest
    assert.equal(guest.phone, '9876543210')
    assert.equal(guest.comment, 'Shared the package')
    assert.equal((await request('POST', input)).status, 200)
    assert.equal(DB.sqlite.prepare('SELECT count(*) AS total FROM guest_management').get().total, 1)
    assert.equal((await request('POST', { ...input, name: 'Different guest' })).status, 409)
    const listing = await request('POST', { action: 'list', page: 1, search: '9876' })
    assert.equal((await listing.json()).guests[0].id, guest.id)
    assert.equal((await (await request('POST', { action: 'list', page: 1, search: 'missing' })).json()).total, 0)
    const changed = { ...guest, comment: 'Call back tomorrow', pricePerPerson: 9000 }
    delete changed.createdAt; delete changed.updatedAt; delete changed.lastCalledAt
    assert.equal((await request('PATCH', changed)).status, 200)
    assert.equal((await request('PATCH', changed)).status, 409)
    const called = await request('POST', { action: 'call', id: guest.id })
    assert.equal(called.status, 200)
    assert.notEqual((await called.json()).guest.lastCalledAt, '')
    assert.equal((await request('POST', { action: 'call', id: crypto.randomUUID() })).status, 409)
    assert.equal((await request('DELETE', { id: guest.id, version: 0 })).status, 409)
    assert.equal((await request('DELETE', { id: guest.id, version: 1 })).status, 200)
    assert.equal(DB.sqlite.prepare('SELECT count(*) AS total FROM guest_management').get().total, 0)
    assert.equal((await request('POST', { ...input, id: crypto.randomUUID(), startDate: '' })).status, 201)
    const insert = DB.sqlite.prepare("INSERT INTO guest_management (id, name, phone, start_date, days, people, price_per_person, comment) VALUES (?, ?, '9876543210', '', 3, 2, 5000, '')")
    for (let index = 0; index < 25; index++) insert.run(crypto.randomUUID(), `Guest ${index}`)
    const firstPage = await (await request('POST', { action: 'list', page: 1, search: '' })).json()
    const secondPage = await (await request('POST', { action: 'list', page: 2, search: '' })).json()
    assert.equal(firstPage.total, 26)
    assert.equal(firstPage.guests.length, 25)
    assert.equal(secondPage.guests.length, 1)
    assert.equal((await request('DELETE', { reset: true }, { authenticated: false })).status, 401)
    assert.equal((await request('DELETE', { reset: true })).status, 200)
    assert.equal(DB.sqlite.prepare('SELECT count(*) AS total FROM guest_management').get().total, 0)
    const unavailable = await onGuestsRequest({ env: { ...env, DB: undefined }, request: new Request('https://avelof.test/api/guests', { method: 'POST', headers: { Origin: 'https://avelof.test', Cookie: `__Host-avelof_admin=${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(input) }) })
    assert.equal(unavailable.status, 503)
    assert.equal((await unavailable.json()).guest, undefined)
  } finally { DB.sqlite.close() }
})

const testHotelJpeg = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////2wBDAf//////////////////////////////////////////////////////////////////////////////////////wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAf/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAAAAf/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCwAB//2Q==', 'base64')
function hotelPayload() {
  return {
    id: crypto.randomUUID(), name: 'Test Valley Hotel', contactName: 'Hotel Owner', phone: '+91 9876543210',
    location: 'Gulmarg', category: 'Premium', description: 'A mountain hotel with comfortable rooms and local hospitality.',
    price: 4200.50, mealPlan: 'Breakfast included', taxDetails: 'Taxes included', heating: 'Centralised heating',
    amenities: ['Wi-Fi', 'Parking'], highlights: ['Mountain views', 'Near the market'], roomTypes: ['Double room'],
    checkIn: '14:00', checkOut: '11:00', totalRooms: 12, publicationConsent: true, website: '',
  }
}
function hotelBucket() {
  return {}
}
function photoCount(DB) {
  return DB.sqlite.prepare('SELECT count(*) AS total FROM registration_photos').get().total
}
function failingPhotoDatabase(DB, failureAt) {
  let count = 0
  return {
    prepare(sql) {
      const statement = DB.prepare(sql)
      if (!sql.startsWith('INSERT INTO registration_photos')) return statement
      return {
        bind(...values) {
          const bound = statement.bind(...values)
          return {
            async run() {
              if (++count === failureAt) throw new Error('Synthetic D1 photo failure')
              return bound.run()
            },
          }
        },
      }
    },
  }
}
async function hotelRequest(DB, bucket, method, data, options = {}) {
  const headers = { Origin: 'https://avelof.test', ...options.headers }
  let body
  if (method === 'POST' && !options.lookup) {
    body = new FormData()
    body.append('details', JSON.stringify(data))
    if (options.auth) body.append('auth', JSON.stringify(options.auth))
    if (options.retainedPhotos !== undefined) body.append('retainedPhotos', JSON.stringify(options.retainedPhotos))
    for (const image of options.photos ?? [testHotelJpeg]) body.append('photos', new Blob([image], { type: options.photoType ?? 'image/jpeg' }), 'test.jpg')
  } else if (data !== undefined) { headers['Content-Type'] = 'application/json'; body = JSON.stringify(data) }
  const env = {
    DB, ENQUIRY_ACCESS_SECRET: 'test-secret-with-more-than-thirty-two-characters',
    ENQUIRY_ADMIN_CODE_HASH: await hashText('123456789012345678901234567890123456789012345678'),
    ...options.env,
  }
  return (options.handler ?? (options.lookup ? onHotelStatusRequest : onHotelRequest))({
    request: new Request(`https://avelof.test/api/${options.lookup ? 'hotel-status' : 'hotels'}${options.query ?? ''}`, { method, headers, ...(body ? { body } : {}) }),
    env, waitUntil: options.waitUntil ?? (() => undefined),
  })
}

function driverPayload() {
  return {
    id: crypto.randomUUID(), fullName: 'Test Public Driver',
    age: 30, phone: '+91 9876543210', licenceNumber: 'JK01 123456789', vehicleNumber: 'JK01AB-1234',
    vehicleId: 'innova-crysta', location: 'Srinagar', seats: 6,
    publicationConsent: true, website: '',
  }
}
const driverRequest = (DB, bucket, method, data, options = {}) => hotelRequest(DB, bucket, method, data, { ...options, handler: onDriverRequest })

for (const kind of ['hotel', 'driver']) {
  test(`${kind} private photo previews and selective edits retain only chosen photos with safe retries`, async () => {
    const DB = database(), bucket = hotelBucket()
    try {
      const request = kind === 'hotel' ? hotelRequest : driverRequest
      const input = kind === 'hotel' ? hotelPayload() : driverPayload()
      const receipt = await (await request(DB, bucket, 'POST', input, { photos: Array(kind === 'hotel' ? 3 : 1).fill(testHotelJpeg) })).json()
      const table = `${kind}_registrations`
      const row = () => DB.sqlite.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(input.id)
      const oldKeys = JSON.parse(row().photo_keys_json)
      const preview = (overrides = {}, headers = {}) => onPartnerPhotosRequest({
        request: new Request('https://avelof.test/api/partner-photos', { method: 'POST', headers: { Origin: 'https://avelof.test', 'Content-Type': 'application/json', ...headers }, body: JSON.stringify({ kind, id: input.id, version: 0, accessCode: receipt.accessCode, ...overrides }) }),
        env: { DB },
      })
      assert.equal((await preview({ accessCode: 'WRNG0000' })).status, 404)
      assert.equal((await preview({ version: 1 })).status, 409)
      assert.equal((await preview({}, { Origin: 'https://other.test' })).status, 403)
      const response = await preview()
      assert.equal(response.status, 200)
      assert.ok(response.headers.get('Cache-Control').includes('no-store'))
      const body = await response.json()
      assert.deepEqual(body.photos, oldKeys.map(() => `data:image/jpeg;base64,${testHotelJpeg.toString('base64')}`))
      assert.ok(!JSON.stringify(body).includes(oldKeys[0]))
      const auth = { accessCode: receipt.accessCode, version: 0, ...(kind === 'driver' ? { identifier: receipt.driverId } : {}) }
      const data = kind === 'driver' ? Object.fromEntries(Object.entries(input).filter(([key]) => key !== 'id')) : input
      const update = (retainedPhotos, photos = [], database = DB) => request(database, bucket, 'POST', data, { auth, photos, retainedPhotos, ...(kind === 'hotel' ? { handler: onHotelUpdateRequest } : {}) })
      for (const indexes of [[], [0, 0], [oldKeys.length], [-1], [0.5], null, 'all']) {
        assert.equal((await update(indexes)).status, 400, JSON.stringify(indexes))
        assert.deepEqual(JSON.parse(row().photo_keys_json), oldKeys)
        assert.equal(photoCount(DB), oldKeys.length)
      }
      const kept = kind === 'hotel' ? [2, 0] : []
      // Upload failure must not remove any existing bytes or change the photo set.
      assert.equal((await update(kept, [testHotelJpeg], failingPhotoDatabase(DB, 1))).status, 503)
      assert.deepEqual(JSON.parse(row().photo_keys_json), oldKeys)
      const result = await update(kept, [testHotelJpeg])
      assert.equal(result.status, 200)
      const saved = await result.json()
      // Hotel cleanup is queued with waitUntil; let its database work finish.
      await new Promise((resolve) => setImmediate(resolve))
      const keys = JSON.parse(row().photo_keys_json)
      assert.deepEqual(keys.slice(0, kept.length), kept.map((index) => oldKeys[index]))
      assert.equal(keys.length, kept.length + 1)
      assert.equal(photoCount(DB), keys.length)
      for (const key of keys) assert.ok(DB.sqlite.prepare('SELECT content FROM registration_photos WHERE photo_key = ?').get(key))
      // Preview indexes belong to a version; stale credentials cannot retrieve the new gallery.
      assert.equal((await preview()).status, 409)
      assert.deepEqual(await (await update(kept, [testHotelJpeg])).json(), saved)
      assert.deepEqual(JSON.parse(row().photo_keys_json), keys)
      assert.equal(photoCount(DB), keys.length)
    } finally { DB.sqlite.close() }
  })
}

test('driver registration is private, idempotent and unique by phone, with protected status lookup', async () => {
  const DB = database(), bucket = hotelBucket()
  try {
    const input = driverPayload()
    const response = await driverRequest(DB, bucket, 'POST', input)
    assert.equal(response.status, 201)
    const receipt = await response.json()
    assert.equal(receipt.status, 'pending')
    assert.equal(receipt.driverId, 'AVELOF-DRV-10001')
    const storedDriver = DB.sqlite.prepare('SELECT phone, details_json FROM driver_registrations WHERE id = ?').get(input.id)
    assert.equal(receipt.accessCode, driverAccessCode(storedDriver))
    const stored = DB.sqlite.prepare('SELECT * FROM driver_registrations WHERE id = ?').get(input.id)
    assert.equal(JSON.parse(stored.details_json).price, undefined)
    assert.equal(Object.hasOwn(stored, 'submitted_price'), false)
    assert.equal(Object.hasOwn(stored, 'price'), false)
    assert.deepEqual(await (await driverRequest(DB, bucket, 'POST', input)).json(), receipt)
    assert.equal(photoCount(DB), 1)
    assert.equal((await driverRequest(DB, bucket, 'POST', { ...input, id: crypto.randomUUID(), phone: '9876543210' })).status, 409)
    const second = await (await driverRequest(DB, bucket, 'POST', { ...input, id: crypto.randomUUID(), phone: '9123456789' })).json()
    assert.equal(second.driverId, 'AVELOF-DRV-10002')
    assert.equal(photoCount(DB), 2)
    assert.equal((await (await driverRequest(DB, bucket, 'GET')).json()).total, 0)
    assert.equal((await driverRequest(DB, bucket, 'GET', undefined, { query: '?scope=admin' })).status, 401)
    for (const identifier of [receipt.driverId, input.phone]) {
      const lookup = await driverRequest(DB, bucket, 'POST', { identifier, accessCode: receipt.accessCode }, { lookup: true })
      assert.equal(lookup.status, 200)
      const owner = (await lookup.json()).driver
      assert.equal(owner.fullName, input.fullName)
      assert.equal(owner.maskedPhone, '9*******10')
      assert.equal(owner.phone, '9876543210')
      assert.equal(owner.age, input.age)
      assert.equal(owner.licenceNumber, input.licenceNumber)
      assert.equal(owner.version, 0)
      assert.equal(owner.ownerNote, undefined)
      assert.equal(owner.photo, undefined)
      assert.equal(Object.hasOwn(owner, 'price'), false)
      assert.equal(owner.accessCode, undefined)
    }
    assert.equal((await driverRequest(DB, bucket, 'POST', { identifier: receipt.driverId, accessCode: 'WRNG0000' }, { lookup: true })).status, 404)
  } finally { DB.sqlite.close() }
})
test('driver private edits hide published listings and preserve IDs, portraits and linked reviews until reapproval', async () => {
  const DB = database(), bucket = hotelBucket()
  try {
    const input = driverPayload()
    const receipt = await (await driverRequest(DB, bucket, 'POST', input)).json()
    DB.sqlite.prepare("UPDATE driver_registrations SET status = 'approved', owner_note = 'Old review note' WHERE id = ?").run(input.id)
    DB.sqlite.prepare("INSERT INTO reviews (id, reviewer_name, experience, rating, review_text, publication_consent, payload_hash, status, driver_id) VALUES (?, 'Guest', 'Driver trip', 5, 'Driver review', 1, 'driver-edit-review', 'published', ?)").run(crypto.randomUUID(), receipt.driverId)
    const { id, ...details } = input
    const edited = { ...details, fullName: 'Updated Driver Name', phone: '9123456789', age: 35, vehicleNumber: 'JK02AB-5678', seats: 5 }
    const auth = { identifier: receipt.driverId, accessCode: receipt.accessCode, version: 0 }
    const update = (data = edited, options = {}) => driverRequest(DB, bucket, 'POST', data, { auth, photos: [], ...options })
    assert.equal((await update(edited, { auth: { ...auth, accessCode: 'NOPE1234' } })).status, 404)
    assert.equal((await update(edited, { headers: { Origin: 'https://other.test' } })).status, 403)
    assert.equal((await update({ ...edited, status: 'approved' })).status, 400)
    assert.equal((await update(edited, { auth: { ...auth, version: 5 } })).status, 409)
    const before = DB.sqlite.prepare('SELECT photo_keys_json FROM driver_registrations WHERE id = ?').get(id)
    const response = await update()
    assert.equal(response.status, 200)
    const updated = await response.json()
    assert.equal(updated.driverId, receipt.driverId)
    assert.equal(updated.status, 'pending')
    assert.notEqual(updated.accessCode, receipt.accessCode)
    const row = DB.sqlite.prepare('SELECT * FROM driver_registrations WHERE id = ?').get(id)
    assert.equal(row.version, 1)
    assert.equal(row.owner_note, '')
    assert.equal(row.photo_keys_json, before.photo_keys_json)
    assert.equal(row.phone, edited.phone)
    assert.equal(JSON.parse(row.private_json).licenceNumber, input.licenceNumber)
    assert.equal((await (await driverRequest(DB, bucket, 'GET')).json()).total, 0)
    assert.equal(photoCount(DB), 1)
    assert.equal(DB.sqlite.prepare('SELECT count(*) AS total FROM reviews WHERE driver_id = ?').get(receipt.driverId).total, 1)
    assert.deepEqual(await (await update()).json(), updated)
    assert.equal(DB.sqlite.prepare('SELECT version FROM driver_registrations WHERE id = ?').get(id).version, 1)
    const owner = (await (await driverRequest(DB, bucket, 'POST', { identifier: receipt.driverId, accessCode: updated.accessCode }, { lookup: true })).json()).driver
    assert.equal(owner.age, 35)
    assert.equal(owner.phone, edited.phone)
    assert.equal(owner.version, 1)
    const login = await access(DB, { action: 'admin-login', code: '123456789012345678901234567890123456789012345678' })
    const Cookie = login.headers.get('Set-Cookie').split(';')[0]
    assert.equal((await driverRequest(DB, bucket, 'PATCH', { id, version: 0, status: 'approved', ownerNote: '', vehicleNumber: edited.vehicleNumber }, { headers: { Cookie } })).status, 409)
    assert.equal((await driverRequest(DB, bucket, 'PATCH', { id, version: 1, status: 'approved', ownerNote: '', vehicleNumber: edited.vehicleNumber }, { headers: { Cookie } })).status, 200)
    const published = (await (await driverRequest(DB, bucket, 'GET')).json()).drivers[0]
    assert.equal(published.fullName, edited.fullName)
    for (const field of ['phone', 'age', 'licenceNumber', 'version']) assert.equal(published[field], undefined)
    assert.equal(published.vehicleNumber, edited.vehicleNumber)
  } finally { DB.sqlite.close() }
})

test('driver edit portrait replacement, failures and duplicate phones leave registration data intact', async () => {
  const DB = database(), bucket = hotelBucket()
  try {
    const input = driverPayload()
    const receipt = await (await driverRequest(DB, bucket, 'POST', input)).json()
    await driverRequest(DB, bucket, 'POST', { ...driverPayload(), phone: '9123456789' })
    const { id, ...details } = input
    const auth = { identifier: receipt.driverId, accessCode: receipt.accessCode, version: 0 }
    const options = { auth, photos: [], headers: { 'CF-Connecting-IP': '192.0.2.41' } }
    assert.equal((await driverRequest(DB, bucket, 'POST', { ...details, phone: '9123456789' }, options)).status, 409)
    assert.equal(photoCount(DB), 2)
    assert.equal((await driverRequest(DB, bucket, 'POST', details, { ...options, photos: [Buffer.from('bad')] })).status, 400)
    assert.equal((await driverRequest(DB, bucket, 'POST', details, { ...options, photos: [testHotelJpeg, testHotelJpeg] })).status, 400)
    const failed = await driverRequest(failingPhotoDatabase(DB, 1), bucket, 'POST', details, { ...options, photos: [testHotelJpeg] })
    assert.equal(failed.status, 503)
    assert.equal(photoCount(DB), 2)
    assert.equal(DB.sqlite.prepare('SELECT version FROM driver_registrations WHERE id = ?').get(id).version, 0)
    const response = await driverRequest(DB, bucket, 'POST', details, { ...options, photos: [testHotelJpeg] })
    assert.equal(response.status, 200)
    assert.equal(photoCount(DB), 2)
    assert.equal(DB.sqlite.prepare('SELECT version FROM driver_registrations WHERE id = ?').get(id).version, 1)
  } finally { DB.sqlite.close() }
})

test('driver public credentials expose only the requested edge characters', () => {
  assert.equal(maskedDriverPhone('9876543210'), '9*******10')
  assert.equal(maskedDriverPhone('98765 43210'), '9*******10')
  assert.equal(maskedDriverPhone('12'), '***')
  assert.equal(maskedDriverLicence('12345'), '12*45')
  assert.equal(maskedDriverLicence('JK01 123456789'), 'JK*********89')
  assert.equal(maskedDriverLicence('jk-01-123456789'), 'JK*********89')
  for (const value of ['', '1', '12', '123', '1234']) assert.equal(maskedDriverLicence(value), '***')
})
test('driver migrations retain legacy access, linked reviews and recorded directory credential consent', () => {
  const sqlite = new DatabaseSync(':memory:')
  try {
    sqlite.exec('PRAGMA foreign_keys = ON')
    const migrations = new URL('../../migrations/', import.meta.url)
    for (const migration of readdirSync(migrations).filter((name) => name.endsWith('.sql') && name < '0016').sort()) sqlite.exec(readFileSync(new URL(migration, migrations), 'utf8'))
    const id = 'f902d940-40df-40b9-bfac-0deec4d05ddd'
    const legacyId = `AVELOF_DRV_${id.replaceAll('-', '').toUpperCase()}`
    sqlite.prepare("INSERT INTO driver_registrations (id, driver_id, phone, private_json, details_json, photo_keys_json, submitted_price, price, publication_consent, payload_hash) VALUES (?, ?, '9876543210', '{}', '{}', '[]', 1000, 1000, 1, 'hash')")
      .run(id, legacyId)
    sqlite.prepare("INSERT INTO reviews (id, reviewer_name, booking_id, experience, rating, title, review_text, driver_id, publication_consent, payload_hash, status, published_at) VALUES (?, '', '', 'Driver experience', 5, '', '', ?, 1, 'review-hash', 'published', strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))")
      .run(crypto.randomUUID(), legacyId)
    sqlite.exec(readFileSync(new URL('0016_driver_reference_ids.sql', migrations), 'utf8'))
    sqlite.exec(readFileSync(new URL('0017_driver_directory_credentials.sql', migrations), 'utf8'))
    assert.equal(sqlite.prepare('SELECT driver_id FROM driver_registrations WHERE id = ?').get(id).driver_id, 'AVELOF-DRV-10001')
    assert.equal(sqlite.prepare('SELECT driver_id FROM reviews').get().driver_id, 'AVELOF-DRV-10001')
    assert.equal(sqlite.prepare('SELECT legacy_driver_id FROM driver_reference_numbers WHERE registration_id = ?').get(id).legacy_driver_id, legacyId)
    const consent = sqlite.prepare('SELECT directory_credentials_consent, directory_credentials_consented_at FROM driver_registrations WHERE id = ?').get(id)
    assert.equal(consent.directory_credentials_consent, 1)
    assert.ok(consent.directory_credentials_consented_at)
    for (const migration of readdirSync(migrations).filter((name) => name.endsWith('.sql') && name > '0017_driver_directory_credentials.sql').sort()) {
      sqlite.exec(readFileSync(new URL(migration, migrations), 'utf8'))
    }
    assert.equal(sqlite.prepare('SELECT driver_id FROM reviews').get().driver_id, 'AVELOF-DRV-10001')
    assert.equal(sqlite.prepare('SELECT legacy_driver_id FROM driver_reference_numbers WHERE registration_id = ?').get(id).legacy_driver_id, legacyId)
    assert.deepEqual(sqlite.prepare('SELECT directory_credentials_consent, directory_credentials_consented_at FROM driver_registrations WHERE id = ?').get(id), consent)
  } finally { sqlite.close() }
})

test('removing legacy driver prices preserves registrations and allows approval of INR 1 records', async () => {
  const DB = database('0019')
  try {
    const inputs = []
    for (const [index, status] of ['pending', 'approved', 'rejected'].entries()) {
      const input = { ...driverPayload(), phone: `987654321${index}` }
      const { id, age, phone, licenceNumber, vehicleNumber, publicationConsent, website, ...details } = input
      void publicationConsent; void website
      const privateDetails = JSON.stringify({ age, phone, licenceNumber, vehicleNumber })
      const price = index === 0 ? 1 : 3200
      DB.sqlite.prepare("INSERT INTO driver_registrations (id, driver_id, phone, private_json, details_json, photo_keys_json, submitted_price, price, publication_consent, payload_hash, status, version, owner_note) VALUES (?, ?, ?, ?, ?, '[]', ?, ?, 1, 'original-hash', ?, 2, 'Reviewed')")
        .run(id, `AVELOF-DRV-${10001 + index}`, phone, privateDetails, JSON.stringify({ ...details, ...(index === 0 ? {} : { price }) }), price, price, status)
      inputs.push({ input, before: DB.sqlite.prepare('SELECT * FROM driver_registrations WHERE id = ?').get(id) })
    }
    DB.sqlite.exec(readFileSync(new URL('../../migrations/0019_remove_driver_prices.sql', import.meta.url), 'utf8'))
    for (const { input, before } of inputs) {
      const after = DB.sqlite.prepare('SELECT * FROM driver_registrations WHERE id = ?').get(input.id)
      const { submitted_price, price, details_json, ...preserved } = before
      void submitted_price; void price
      const details = JSON.parse(details_json)
      delete details.price
      assert.deepEqual({ ...after }, { ...preserved, details_json: JSON.stringify(details) })
    }
    const login = await access(DB, { action: 'admin-login', code: '123456789012345678901234567890123456789012345678' })
    const Cookie = login.headers.get('Set-Cookie').split(';')[0]
    const input = inputs[0].input
    const approval = await driverRequest(DB, hotelBucket(), 'PATCH', {
      id: input.id, version: 2, status: 'approved', vehicleNumber: input.vehicleNumber, ownerNote: 'Approved without a rate.',
    }, { headers: { Cookie } })
    assert.equal(approval.status, 200)
    const approved = (await approval.json()).driver
    assert.equal(approved.status, 'approved')
    assert.equal(approved.version, 3)
    assert.equal(Object.hasOwn(approved, 'price'), false)
  } finally { DB.sqlite.close() }
})

test('hotel reference migration assigns sequential location IDs and preserves legacy references', () => {
  const sqlite = new DatabaseSync(':memory:')
  try {
    sqlite.exec('PRAGMA foreign_keys = ON')
    const migrations = new URL('../../migrations/', import.meta.url)
    for (const migration of readdirSync(migrations).filter((name) => name.endsWith('.sql') && name < '0018').sort()) sqlite.exec(readFileSync(new URL(migration, migrations), 'utf8'))
    const input = hotelPayload()
    const legacyId = `AVELOF_HTL_${input.id.replaceAll('-', '').toUpperCase()}`
    const { id, phone, contactName, publicationConsent, website, ...details } = input
    void publicationConsent; void website
    sqlite.prepare("INSERT INTO hotel_registrations (id, hotel_id, phone, contact_name, details_json, photo_keys_json, submitted_price, price, publication_consent, payload_hash) VALUES (?, ?, ?, ?, ?, '[]', ?, ?, 1, 'hotel-hash')")
      .run(id, legacyId, phone, contactName, JSON.stringify(details), input.price, input.price)
    sqlite.prepare("INSERT INTO reviews (id, reviewer_name, experience, rating, review_text, publication_consent, payload_hash, status, hotel_id) VALUES (?, 'Guest', 'Hotel stay', 5, 'Legacy hotel review', 1, 'review-hash', 'published', ?)")
      .run(crypto.randomUUID(), legacyId)
    sqlite.exec(readFileSync(new URL('0018_hotel_reference_ids.sql', migrations), 'utf8'))
    assert.equal(sqlite.prepare('SELECT hotel_id FROM hotel_registrations WHERE id = ?').get(id).hotel_id, 'AVELOF_HTL_10001GLM')
    assert.equal(sqlite.prepare('SELECT hotel_id FROM reviews').get().hotel_id, 'AVELOF_HTL_10001GLM')
    assert.equal(sqlite.prepare('SELECT legacy_hotel_id FROM hotel_reference_numbers WHERE registration_id = ?').get(id).legacy_hotel_id, legacyId)
  } finally { sqlite.close() }
})

test('driver approval needs no price, excludes private data and hides photos on rejection', async () => {
  const DB = database(), bucket = hotelBucket()
  try {
    const input = driverPayload()
    assert.equal((await driverRequest(DB, bucket, 'POST', input)).status, 201)
    const secret = 'test-secret-with-more-than-thirty-two-characters'
    const login = await access(DB, { action: 'admin-login', code: '123456789012345678901234567890123456789012345678' })
    const Cookie = login.headers.get('Set-Cookie').split(';')[0]
    const adminHash = await hashText('123456789012345678901234567890123456789012345678')
    const edit = { id: input.id, version: 0, status: 'approved', ownerNote: 'Approved after manual review.', vehicleNumber: input.vehicleNumber }
    const photo = (index = '0', headers = {}) => onDriverImageRequest({ request: new Request(`https://avelof.test/api/driver-images/${input.id}/${index}`, { headers }), params: { id: input.id, index }, env: { DB, ENQUIRY_ACCESS_SECRET: secret, ENQUIRY_ADMIN_CODE_HASH: adminHash } })
    assert.equal((await photo()).status, 404)
    assert.equal((await photo('0', { Cookie })).status, 200)
    assert.equal((await driverRequest(DB, bucket, 'PATCH', edit)).status, 401)
    assert.equal((await driverRequest(DB, bucket, 'PATCH', edit, { headers: { Cookie, Origin: 'https://elsewhere.test' } })).status, 403)
    assert.equal((await driverRequest(DB, bucket, 'PATCH', { ...edit, price: 1 }, { headers: { Cookie } })).status, 400)
    for (const invalid of [{ vehicleNumber: 'JK01AB123' }, { status: 'invalid' }, { ownerNote: 'a'.repeat(1001) }]) {
      assert.equal((await driverRequest(DB, bucket, 'PATCH', { ...edit, ...invalid }, { headers: { Cookie } })).status, 400)
    }
    const approval = await driverRequest(DB, bucket, 'PATCH', edit, { headers: { Cookie } })
    assert.equal(approval.status, 200)
    assert.equal(Object.hasOwn((await approval.json()).driver, 'price'), false)
    assert.equal((await driverRequest(DB, bucket, 'PATCH', edit, { headers: { Cookie } })).status, 409)
    const driver = (await (await driverRequest(DB, bucket, 'GET')).json()).drivers[0]
    assert.equal(Object.hasOwn(driver, 'price'), false)
    assert.equal(driver.fullName, input.fullName)
    assert.equal(driver.maskedPhone, '9*******10')
    assert.equal(driver.maskedLicenceNumber, 'JK*********89')
    assert.equal(driver.vehicleNumber, input.vehicleNumber)
    assert.equal(driver.vehicleName, 'Toyota Innova Crysta')
    for (const key of ['age', 'phone', 'licenceNumber', 'private_json', 'ownerNote', 'payload_hash']) assert.equal(driver[key], undefined)
    assert.equal(driver.photo, `/api/driver-images/${input.id}/0`)
    assert.equal((await photo()).headers.get('Cache-Control'), 'private, no-store')
    assert.equal((await photo('1')).status, 404)
    assert.equal((await driverRequest(DB, bucket, 'PATCH', { ...edit, version: 1, status: 'rejected' }, { headers: { Cookie } })).status, 200)
    assert.equal((await photo()).status, 404)
    assert.equal((await (await driverRequest(DB, bucket, 'GET')).json()).total, 0)
  } finally { DB.sqlite.close() }
})
test('D1 numeric BLOB arrays are restored to exact JPEG response bytes', () => {
  const restored = registrationPhotoBytes(Array.from(testHotelJpeg))
  assert.deepEqual(restored, new Uint8Array(testHotelJpeg))
  assert.equal(validHotelJpeg(restored), true)
})
test('driver numbers accept spaces and omitted separators and persist a dash before the last four digits', async () => {
  const DB = database(), bucket = hotelBucket()
  try {
    for (const [index, vehicleNumber] of ['JK13J7748', 'JK 13 J 7748', 'jk13j-7748', 'DL01AB1234', 'pb 10 ab 5678', 'PB01B-3302', 'dl 01 abc 1234'].entries()) {
      const input = { ...driverPayload(), vehicleNumber, phone: `987654321${index}` }
      const response = await driverRequest(DB, bucket, 'POST', input, { headers: { 'CF-Connecting-IP': `192.0.2.${index + 60}` } })
      assert.equal(response.status, 201)
      const stored = DB.sqlite.prepare('SELECT private_json FROM driver_registrations WHERE id = ?').get(input.id)
      assert.equal(JSON.parse(stored.private_json).vehicleNumber, ['JK13J-7748', 'JK13J-7748', 'JK13J-7748', 'DL01AB-1234', 'PB10AB-5678', 'PB01B-3302', 'DL01ABC-1234'][index])
    }
  } finally { DB.sqlite.close() }
})

test('driver approval accepts one to three series letters and rejects malformed registration numbers', async () => {
  const DB = database(), bucket = hotelBucket()
  try {
    const input = driverPayload()
    await driverRequest(DB, bucket, 'POST', input)
    const login = await access(DB, { action: 'admin-login', code: '123456789012345678901234567890123456789012345678' })
    const Cookie = login.headers.get('Set-Cookie').split(';')[0]
    let version = 0
    for (const vehicleNumber of ['PB01-3302', 'PB01ABCD-3302', 'PB1B-3302', 'P01B-3302', 'PB01B-302', 'PB01B-33302', 'PBO1B-3302']) {
      const response = await driverRequest(DB, bucket, 'PATCH', { id: input.id, version, status: 'approved', ownerNote: '', vehicleNumber }, { headers: { Cookie } })
      assert.equal(response.status, 400, vehicleNumber)
    }
    for (const [vehicleNumber, expected] of [['PB01B-3302', 'PB01B-3302'], ['pb 01 ab 3302', 'PB01AB-3302'], ['pb01abc3302', 'PB01ABC-3302']]) {
      const response = await driverRequest(DB, bucket, 'PATCH', { id: input.id, version, status: 'approved', ownerNote: '', vehicleNumber }, { headers: { Cookie } })
      assert.equal(response.status, 200, vehicleNumber)
      assert.equal((await response.json()).driver.vehicleNumber, expected)
      version++
    }
  } finally { DB.sqlite.close() }
})

test('driver validation and failed uploads never return success or leave unreferenced photos', async () => {
  const DB = database(), bucket = hotelBucket()
  try {
    for (const [index, invalid] of [{ age: 17 }, { seats: 2.5 }, { price: -1 }, { vehicleId: 'Invalid' }, { location: 'Gulmarg' }, { vehicleNumber: 'JK01AB123' }, { vehicleNumber: 'DL01AB-123' }].entries()) {
      assert.equal((await driverRequest(DB, bucket, 'POST', { ...driverPayload(), ...invalid }, { headers: { 'CF-Connecting-IP': `192.0.2.${index + 1}` } })).status, 400)
    }
    assert.equal((await driverRequest(DB, bucket, 'POST', driverPayload(), { photos: [testHotelJpeg, testHotelJpeg], headers: { 'CF-Connecting-IP': '192.0.2.10' } })).status, 400)
    assert.equal((await driverRequest(DB, bucket, 'POST', driverPayload(), { photos: [] })).status, 400)
  } finally { DB.sqlite.close() }
  const failedDB = database(), failedBucket = hotelBucket()
  try {
    assert.equal((await driverRequest(failingPhotoDatabase(failedDB, 1), failedBucket, 'POST', driverPayload())).status, 503)
    assert.equal(photoCount(failedDB), 0)
    assert.equal(failedDB.sqlite.prepare('SELECT count(*) AS total FROM driver_registrations').get().total, 0)
  } finally { failedDB.sqlite.close() }
})
test('approved driver selections are preserved in masked booking summaries without private contacts', async () => {
  const DB = database(), bucket = hotelBucket()
  try {
    const input = driverPayload()
    const receipt = await (await driverRequest(DB, bucket, 'POST', input)).json()
    DB.sqlite.prepare("UPDATE driver_registrations SET status = 'approved' WHERE id = ?").run(input.id)
    const booking = payload('car')
    booking.fields.carRental = `Toyota Innova Crysta (${receipt.driverId})`
    const saved = await (await send(DB, booking)).json()
    const summary = await (await access(DB, { action: 'booking-summary', reference: saved.reference })).json()
    assert.equal(summary.booking.bookingDetails.name, booking.fields.carRental)
    assert.equal(JSON.stringify(summary).includes(input.fullName), false)
    assert.equal(JSON.stringify(summary).includes(input.licenceNumber), false)
    DB.sqlite.prepare('UPDATE enquiries SET fields_json = ? WHERE public_reference = ?').run(JSON.stringify({ ...booking.fields, carRental: `Private driver phone (${receipt.driverId})` }), saved.reference)
    const safe = await (await access(DB, { action: 'booking-summary', reference: saved.reference })).json()
    assert.equal(JSON.stringify(safe).includes('Private driver phone'), false)
  } finally { DB.sqlite.close() }
})
test('concurrent driver submissions save once and queue one notification', async () => {
  const DB = database(), bucket = hotelBucket(), tasks = []
  try {
    const input = driverPayload()
    const options = { waitUntil: (task) => tasks.push(task), env: { ENQUIRY_VAPID_PUBLIC_KEY: 'test-public-key', ENQUIRY_VAPID_PRIVATE_KEY: 'test-private-key', ENQUIRY_VAPID_SUBJECT: 'mailto:info@avelof.in' } }
    const responses = await Promise.all([driverRequest(DB, bucket, 'POST', input, options), driverRequest(DB, bucket, 'POST', input, options)])
    assert.deepEqual(responses.map((response) => response.status).sort(), [200, 201])
    assert.equal(photoCount(DB), 1)
    assert.equal(DB.sqlite.prepare('SELECT count(*) AS total FROM driver_registrations').get().total, 1)
    assert.equal(tasks.length, 1)
    await Promise.all(tasks)
  } finally { DB.sqlite.close() }
})
test('uncertain driver database response preserves saved photos and permits safe retry', async () => {
  const DB = database(), bucket = hotelBucket()
  const uncertain = { prepare(sql) {
    const statement = DB.prepare(sql)
    if (!sql.startsWith('INSERT INTO driver_registrations')) return statement
    return { bind(...values) {
      const bound = statement.bind(...values)
      return { async first() { await bound.first(); throw new Error('Synthetic lost driver database response') } }
    } }
  } }
  try {
    const input = driverPayload()
    assert.equal((await driverRequest(uncertain, bucket, 'POST', input)).status, 503)
    assert.equal(photoCount(DB), 1)
    assert.equal(DB.sqlite.prepare('SELECT count(*) AS total FROM driver_registrations').get().total, 1)
    assert.equal((await driverRequest(DB, bucket, 'POST', input)).status, 200)
    assert.equal(photoCount(DB), 1)
  } finally { DB.sqlite.close() }
})
test('hotel room-only and meal add-on rates survive approval, including free meals', async () => {
  const DB = database(), bucket = hotelBucket()
  try {
    const input = { ...hotelPayload(), mealPlan: 'Room only', breakfastPrice: 500, dinnerPrice: 650 }
    assert.equal((await hotelRequest(DB, bucket, 'POST', input)).status, 201)
    const login = await access(DB, { action: 'admin-login', code: '123456789012345678901234567890123456789012345678' })
    const Cookie = login.headers.get('Set-Cookie').split(';')[0]
    const edit = { id: input.id, version: 0, status: 'approved', price: 3800, ownerNote: '', breakfastPrice: 0, dinnerPrice: 700 }
    assert.equal((await hotelRequest(DB, bucket, 'PATCH', { ...edit, dinnerPrice: undefined }, { headers: { Cookie } })).status, 400)
    assert.equal((await hotelRequest(DB, bucket, 'PATCH', edit, { headers: { Cookie } })).status, 200)
    const published = (await (await hotelRequest(DB, bucket, 'GET')).json()).hotels[0]
    assert.equal(published.price, 0)
    assert.equal(published.originalPrice, undefined)
    assert.equal(published.breakfastPrice, undefined)
    assert.equal(published.dinnerPrice, undefined)
    assert.equal(published.mealOptionsAvailable, true)
    const admin = (await (await hotelRequest(DB, bucket, 'GET', undefined, { query: '?scope=admin', headers: { Cookie } })).json()).hotels[0]
    assert.equal(admin.price, 3800)
    assert.equal(admin.breakfastPrice, 0)
    assert.equal(admin.dinnerPrice, 700)
    assert.equal(published.mealPlan, 'Room only')
  } finally { DB.sqlite.close() }
})

test('hotel map coordinates validate, survive private edits and moderation, and clear explicitly', async () => {
  const DB = database(), bucket = hotelBucket()
  try {
    const base = hotelPayload()
    const invalidPins = [
      { latitude: 0 }, { longitude: 0 }, { latitude: null, longitude: 0 },
      { latitude: 91, longitude: 0 }, { latitude: 0, longitude: -181 },
      { latitude: '34', longitude: 74 }, { latitude: null, longitude: 74 },
    ]
    for (const [index, pin] of invalidPins.entries()) {
      assert.equal((await hotelRequest(DB, bucket, 'POST', { ...base, ...pin }, { headers: { 'CF-Connecting-IP': `192.0.2.${index + 1}` } })).status, 400)
    }
    const input = { ...base, latitude: 34.123456, longitude: 74.123456 }
    const receipt = await (await hotelRequest(DB, bucket, 'POST', input, { headers: { 'CF-Connecting-IP': '192.0.2.50' } })).json()
    assert.equal(receipt.saved, true)
    assert.deepEqual(await (await hotelRequest(DB, bucket, 'POST', input, { headers: { 'CF-Connecting-IP': '192.0.2.50' } })).json(), receipt)
    let row = DB.sqlite.prepare('SELECT latitude, longitude FROM hotel_registrations WHERE id = ?').get(input.id)
    assert.equal(row.latitude, input.latitude)
    assert.equal(row.longitude, input.longitude)
    assert.equal((await (await hotelRequest(DB, bucket, 'GET')).json()).total, 0)
    let owner = (await (await hotelRequest(DB, bucket, 'POST', { identifier: receipt.hotelId, accessCode: receipt.accessCode }, { lookup: true })).json()).hotel
    assert.equal(owner.latitude, input.latitude)
    assert.equal(owner.longitude, input.longitude)

    const updateOptions = { handler: onHotelUpdateRequest, photos: [], auth: { version: 0, accessCode: receipt.accessCode } }
    assert.equal((await hotelRequest(DB, bucket, 'POST', { ...input, longitude: 181 }, updateOptions)).status, 400)
    const { latitude, longitude, ...withoutPin } = input
    const update = await hotelRequest(DB, bucket, 'POST', withoutPin, updateOptions)
    assert.equal(update.status, 200)
    assert.equal((await hotelRequest(DB, bucket, 'POST', withoutPin, updateOptions)).status, 200)
    row = DB.sqlite.prepare('SELECT latitude, longitude FROM hotel_registrations WHERE id = ?').get(input.id)
    assert.equal(row.latitude, latitude)
    assert.equal(row.longitude, longitude)
    const login = await access(DB, { action: 'admin-login', code: '123456789012345678901234567890123456789012345678' })
    const Cookie = login.headers.get('Set-Cookie').split(';')[0]
    const admin = (await (await hotelRequest(DB, bucket, 'GET', undefined, { query: '?scope=admin', headers: { Cookie } })).json()).hotels[0]
    assert.equal(admin.latitude, latitude)
    assert.equal(admin.longitude, longitude)
    const edit = { id: input.id, version: 1, status: 'approved', price: input.price, ownerNote: '' }
    assert.equal((await hotelRequest(DB, bucket, 'PATCH', { ...edit, latitude: 1 }, { headers: { Cookie } })).status, 400)
    assert.equal((await hotelRequest(DB, bucket, 'PATCH', edit, { headers: { Cookie } })).status, 200)
    let listing = (await (await hotelRequest(DB, bucket, 'GET')).json()).hotels[0]
    assert.equal(listing.latitude, latitude)
    assert.equal(listing.longitude, longitude)
    assert.equal(listing.phone, undefined)
    assert.equal(listing.contactName, undefined)
    assert.equal((await hotelRequest(DB, bucket, 'PATCH', { ...edit, version: 2, latitude: -90, longitude: 180 }, { headers: { Cookie } })).status, 200)
    listing = (await (await hotelRequest(DB, bucket, 'GET')).json()).hotels[0]
    assert.equal(listing.latitude, -90)
    assert.equal(listing.longitude, 180)
    const clearOptions = { ...updateOptions, auth: { ...updateOptions.auth, version: 3 } }
    assert.equal((await hotelRequest(DB, bucket, 'POST', { ...withoutPin, latitude: null, longitude: null }, clearOptions)).status, 200)
    owner = (await (await hotelRequest(DB, bucket, 'POST', { identifier: receipt.hotelId, accessCode: receipt.accessCode }, { lookup: true })).json()).hotel
    assert.equal(owner.latitude, undefined)
    assert.equal(owner.longitude, undefined)
    assert.equal((await hotelRequest(DB, bucket, 'PATCH', { ...edit, version: 4, latitude: 0, longitude: 0 }, { headers: { Cookie } })).status, 200)
    assert.equal((await hotelRequest(DB, bucket, 'PATCH', { ...edit, version: 5, latitude: null, longitude: null }, { headers: { Cookie } })).status, 200)
    listing = (await (await hotelRequest(DB, bucket, 'GET')).json()).hotels[0]
    assert.equal(listing.latitude, undefined)
    assert.equal(listing.longitude, undefined)
    const setOptions = { ...updateOptions, auth: { ...updateOptions.auth, version: 6 } }
    assert.equal((await hotelRequest(DB, bucket, 'POST', { ...withoutPin, latitude: 1, longitude: 2 }, setOptions)).status, 200)
    owner = (await (await hotelRequest(DB, bucket, 'POST', { identifier: receipt.hotelId, accessCode: receipt.accessCode }, { lookup: true })).json()).hotel
    assert.equal(owner.latitude, 1)
    assert.equal(owner.longitude, 2)
    DB.sqlite.prepare('UPDATE hotel_registrations SET latitude = NULL, longitude = NULL WHERE id = ?').run(input.id)
    assert.throws(() => DB.sqlite.prepare('UPDATE hotel_registrations SET latitude = 1 WHERE id = ?').run(input.id))
    assert.throws(() => DB.sqlite.prepare('UPDATE hotel_registrations SET latitude = 91, longitude = 1 WHERE id = ?').run(input.id))
  } finally { DB.sqlite.close() }
})

test('coordinate schemas reject non-finite numbers and migration preserves old rows', () => {
  for (const latitude of [NaN, Infinity, -Infinity]) {
    assert.equal(hotelSubmissionSchema.safeParse({ ...hotelPayload(), latitude, longitude: 0 }).success, false)
    assert.equal(hotelModerationSchema.safeParse({ id: crypto.randomUUID(), version: 0, status: 'pending', price: 1, ownerNote: '', latitude, longitude: 0 }).success, false)
    assert.equal(businessSubmissionSchema.safeParse({
      id: crypto.randomUUID(), name: 'Sample', kind: 'shop', location: 'Srinagar', address: 'Market',
      description: 'A locally owned shop with handmade gifts and crafts for visitors.', website: '',
      contactName: 'Owner', contactPhone: '9876543210', contactEmail: 'owner@example.test',
      publicationConsent: true, latitude, longitude: 0,
    }).success, false)
  }
  const DB = database('0022_business_map_coordinates.sql')
  try {
    const hotel = hotelPayload()
    DB.sqlite.prepare("INSERT INTO hotel_registrations (id, hotel_id, phone, contact_name, details_json, photo_keys_json, submitted_price, price, publication_consent, payload_hash) VALUES (?, ?, ?, ?, ?, '[]', 1, 1, 1, 'hash')")
      .run(hotel.id, `AVELOF_HTL_${hotel.id.replaceAll('-', '').toUpperCase()}`, '9876543210', 'Owner', '{}')
    const businessId = crypto.randomUUID()
    DB.sqlite.prepare("INSERT INTO business_registrations (id, contact_name, contact_phone, contact_email, details_json, photo_key, publication_consent, payload_hash) VALUES (?, 'Owner', '9876543210', 'owner@example.test', '{}', 'photo', 1, 'hash')").run(businessId)
    DB.sqlite.exec(readFileSync(new URL('../../migrations/0022_business_map_coordinates.sql', import.meta.url), 'utf8'))
    for (const [table, id] of [['hotel_registrations', hotel.id], ['business_registrations', businessId]]) {
      const row = DB.sqlite.prepare(`SELECT latitude, longitude FROM ${table} WHERE id = ?`).get(id)
      assert.equal(row.latitude, null)
      assert.equal(row.longitude, null)
      assert.throws(() => DB.sqlite.prepare(`UPDATE ${table} SET latitude = 1 WHERE id = ?`).run(id))
      assert.throws(() => DB.sqlite.prepare(`UPDATE ${table} SET latitude = 'invalid', longitude = 1 WHERE id = ?`).run(id))
    }
  } finally { DB.sqlite.close() }
})

test('hotel seasonal room prices change only from 6 December 2026 and round to whole rupees', () => {
  for (const [date, expected] of [['2026-12-04', 2310], ['2026-12-05', 2310], ['2026-12-06', 2541], ['2027-01-01', 2541]]) {
    assert.equal(hotelRoomPriceForDate(2310, date), expected)
  }
  assert.equal(hotelRoomPriceForDate(0, '2026-12-06'), 0)
  assert.equal(hotelRoomPriceForDate(1848, '2026-12-06'), 2033)
  assert.equal(hotelRoomPriceForDate(15, '2026-12-06'), 17)
  for (const invalid of ['2026-02-30', '2026-13-01', 'bad', '2026-2-01']) assert.throws(() => hotelDateValue(invalid), RangeError)
  assert.throws(() => hotelRoomPriceForDate(-1), RangeError)
})

test('seasonal hotel estimates split nights at the boundary, exclude checkout and leave meals unchanged', () => {
  assert.equal(hotelStayPrice(2310, 500, '2026-12-04', '2026-12-06', 1).total, 5620)
  const mixed = hotelStayPrice(2310, 500, '2026-12-05', '2026-12-07', 2)
  assert.deepEqual(mixed, { nights: 2, groups: [{ nights: 1, roomRate: 2310 }, { nights: 1, roomRate: 2541 }], minNightly: 2810, maxNightly: 3041, total: 11702 })
  assert.equal(hotelStayPrice(2310, 500, '2026-12-06', '2026-12-08', 1).total, 6082)
  assert.equal(hotelStayPrice(1848, 0, '2026-12-05', '2026-12-07', 3).total, 11643)
  assert.equal(hotelStayPrice(0, 500, '2026-12-05', '2026-12-07', 1).total, 1000)
  assert.equal(hotelStayPrice(2310, 500, '2027-02-28', '2027-03-01', 1).nights, 1)
  assert.equal(hotelStayPrice(2310, 500, '2028-02-28', '2028-03-01', 1).nights, 2)
  for (const [start, end, rooms] of [['2026-12-05', '2026-12-05', 1], ['2026-12-07', '2026-12-05', 1], ['2026-12-05', '2026-12-07', 0], ['2026-12-05', '2026-12-07', 1.5]]) {
    assert.throws(() => hotelStayPrice(2310, 500, start, end, rooms), RangeError)
  }
})

test('hotel enquiries preserve the selected seasonal stay estimate and breakdown in D1', async () => {
  const DB = database()
  try {
    const body = payload('hotel')
    Object.assign(body.fields, { checkInDate: '2026-12-05', checkOutDate: '2026-12-07', roomCount: '1', desiredBudget: '5000', hotelStayEstimate: '₹5,851 for 1 room over 2 nights; subject to availability and final confirmation', hotelPriceBreakdown: '1 night × ₹2,310 room-only per room; 1 night × ₹2,541 room-only per room; meals ₹500 per room/night; 1 room. Check-out not charged.' })
    assert.equal((await send(DB, body)).status, 201)
    const saved = JSON.parse(DB.sqlite.prepare('SELECT fields_json FROM enquiries WHERE reference = ?').get(body.reference).fields_json)
    assert.equal(saved.desiredBudget, '5000')
    assert.equal(saved.hotelStayEstimate, body.fields.hotelStayEstimate)
    assert.equal(saved.hotelPriceBreakdown, body.fields.hotelPriceBreakdown)
  } finally { DB.sqlite.close() }
})

test('hotel bargaining budgets are private and available to the signed-in owner', async () => {
  const DB = database()
  try {
    const body = payload('hotel')
    body.fields.desiredBudget = '54321'
    body.fields.lowestOnlinePrice = '65432'
    Object.assign(body.fields, { roomCount: '2', extraBed: 'Included', extraBedRooms: '2' })
    body.fields.customDetails = 'A quiet room, please'
    const response = await send(DB, body)
    assert.equal(response.status, 201)
    const receipt = await response.json()
    const publicResult = await (await access(DB, { action: 'booking-search', identifier: receipt.reference })).json()
    assert.doesNotMatch(JSON.stringify(publicResult), /54321|65432|A quiet room/)
    assert.doesNotMatch(JSON.stringify(publicResult), /extraBedRooms/)
    const login = await access(DB, { action: 'admin-login', code: '123456789012345678901234567890123456789012345678' })
    const Cookie = login.headers.get('Set-Cookie').split(';')[0]
    const owner = await (await access(DB, undefined, { headers: { Cookie } })).json()
    assert.equal(owner.enquiries[0].fields.desiredBudget, '54321')
    assert.equal(owner.enquiries[0].fields.lowestOnlinePrice, '65432')
    assert.equal(owner.enquiries[0].fields.extraBedRooms, '2')
    assert.equal(owner.enquiries[0].fields.customDetails, 'A quiet room, please')
    for (const invalid of ['-1', '2.5', '10000000', 'abc']) {
      assert.equal((await send(DB, { ...body, reference: `AV-${crypto.randomUUID().toUpperCase()}`, fields: { ...body.fields, desiredBudget: invalid } })).status, 400)
      assert.equal((await send(DB, { ...body, reference: `AV-${crypto.randomUUID().toUpperCase()}`, fields: { ...body.fields, lowestOnlinePrice: invalid } })).status, 400)
    }
  } finally { DB.sqlite.close() }
})

test('customer hotel room rates add fifty percent and round up without floating-point errors', () => {
  for (const [base, expected] of [[1, 2], [100, 150], [100.01, 151], [2000, 3000], [2600.50, 3901], [1000000, 1500000]]) {
    assert.equal(customerHotelRate(base), expected)
  }
})

test('room-type rates persist, require consistent minimum prices and remain editable during moderation', async () => {
  const DB = database(), bucket = hotelBucket()
  try {
    const roomRates = [{ roomType: 'Standard', count: 2, price: 2500.50 }, { roomType: 'Suite', count: 1, price: 6000 }]
    const input = { ...hotelPayload(), roomRates, roomTypes: ['Standard (2 rooms)', 'Suite (1 room)'], totalRooms: 3, price: 2500.50, mealPlan: 'Room only', breakfastPrice: 400, dinnerPrice: 600 }
    for (const [index, invalid] of [
      { price: 6000 }, { totalRooms: 4 }, { roomTypes: ['Standard (2 rooms)'] },
      { roomRates: [roomRates[0], roomRates[0]] }, { roomRates: [{ ...roomRates[0], price: -1 }] },
      { roomRates: [{ ...roomRates[0], count: 0 }] }, { roomRates: [{ ...roomRates[0], roomType: 'Unknown' }] },
    ].entries()) {
      assert.equal((await hotelRequest(DB, bucket, 'POST', { ...input, ...invalid }, { headers: { 'CF-Connecting-IP': `192.0.2.${index + 1}` } })).status, 400)
    }
    const receipt = await (await hotelRequest(DB, bucket, 'POST', input)).json()
    assert.equal(receipt.saved, true)
    const stored = JSON.parse(DB.sqlite.prepare('SELECT details_json FROM hotel_registrations WHERE id = ?').get(input.id).details_json)
    assert.deepEqual(stored.roomRates, roomRates)
    const login = await access(DB, { action: 'admin-login', code: '123456789012345678901234567890123456789012345678' })
    const Cookie = login.headers.get('Set-Cookie').split(';')[0]
    const reviewed = roomRates.map((room) => ({ ...room, price: room.price + 100 }))
    const edit = { id: input.id, version: 0, status: 'approved', ownerNote: '', price: 2600.50, breakfastPrice: 0, dinnerPrice: 700, roomRates: reviewed }
    for (const invalid of [{ roomRates: undefined }, { price: 0 }, { price: 6100 }, { roomRates: [reviewed[0]] }, { roomRates: reviewed.map((room) => ({ ...room, count: 9 })) }]) {
      assert.equal((await hotelRequest(DB, bucket, 'PATCH', { ...edit, ...invalid }, { headers: { Cookie } })).status, 400)
    }
    assert.equal((await hotelRequest(DB, bucket, 'PATCH', edit, { headers: { Cookie } })).status, 200)
    const published = (await (await hotelRequest(DB, bucket, 'GET')).json()).hotels[0]
    assert.deepEqual(published.roomRates, [
      { roomType: 'Standard', price: 0 },
      { roomType: 'Suite', price: 0 },
    ])
    assert.equal(published.price, 0)
    assert.equal(published.breakfastPrice, undefined)
    assert.equal(published.dinnerPrice, undefined)
    assert.equal(published.mealOptionsAvailable, true)
    assert.equal(published.defaultRoomType, 'Standard')
    const admin = (await (await hotelRequest(DB, bucket, 'GET', undefined, { query: '?scope=admin', headers: { Cookie } })).json()).hotels[0]
    assert.deepEqual(admin.roomRates, reviewed)
    assert.equal(admin.price, 2600.50)
    const lookup = (await (await hotelRequest(DB, bucket, 'POST', { identifier: receipt.hotelId, accessCode: receipt.accessCode }, { lookup: true })).json()).hotel
    assert.deepEqual(lookup.roomRates, reviewed)
    const enquiry = payload('hotel')
    enquiry.fields = { ...enquiry.fields, preferredStay: `${input.name} (${receipt.hotelId})`, roomType: 'Suite', nightlyRate: 'INR 6,800 per room per night for 2 adults', breakfast: 'Included', dinner: 'Included' }
    assert.equal((await send(DB, enquiry)).status, 201)
    const savedEnquiry = JSON.parse(DB.sqlite.prepare('SELECT fields_json FROM enquiries WHERE reference = ?').get(enquiry.reference).fields_json)
    assert.equal(savedEnquiry.roomType, 'Suite')
    assert.equal(savedEnquiry.nightlyRate, enquiry.fields.nightlyRate)
  } finally { DB.sqlite.close() }
})

test('hotel heating options persist through private editing and approved listings', async () => {
  const DB = database(), bucket = hotelBucket()
  try {
    const input = { ...hotelPayload(), heating: 'Hot & cold AC' }
    const registered = await hotelRequest(DB, bucket, 'POST', input)
    assert.equal(registered.status, 201)
    const receipt = await registered.json()
    const lookup = () => hotelRequest(DB, bucket, 'POST', { identifier: receipt.hotelId, accessCode: receipt.accessCode }, { lookup: true })
    assert.equal((await (await lookup()).json()).hotel.heating, 'Hot & cold AC')
    assert.equal((await (await lookup()).json()).hotel.hotColdAc, true)
    const login = await access(DB, { action: 'admin-login', code: '123456789012345678901234567890123456789012345678' })
    const Cookie = login.headers.get('Set-Cookie').split(';')[0]
    assert.equal((await hotelRequest(DB, bucket, 'PATCH', { id: input.id, version: 0, status: 'approved', ownerNote: '', price: input.price }, { headers: { Cookie } })).status, 200)
    assert.equal((await (await hotelRequest(DB, bucket, 'GET')).json()).hotels[0].heating, 'Hot & cold AC')
    assert.equal((await hotelRequest(DB, bucket, 'POST', { ...input, heating: 'Room heaters' }, { handler: onHotelUpdateRequest, auth: { accessCode: receipt.accessCode, version: 1 }, photos: [] })).status, 200)
    assert.equal((await (await lookup()).json()).hotel.heating, 'Room heaters')
    assert.equal((await (await lookup()).json()).hotel.hotColdAc, false)
    const updated = { ...input, heating: 'Centralised heating', hotColdAc: true }
    assert.equal((await hotelRequest(DB, bucket, 'POST', updated, { handler: onHotelUpdateRequest, auth: { accessCode: receipt.accessCode, version: 2 }, photos: [] })).status, 200)
    assert.equal((await (await lookup()).json()).hotel.hotColdAc, true)
    assert.equal((await hotelRequest(DB, bucket, 'PATCH', { id: input.id, version: 3, status: 'approved', ownerNote: '', price: input.price, hotColdAc: false }, { headers: { Cookie } })).status, 200)
    const publicHotel = (await (await hotelRequest(DB, bucket, 'GET')).json()).hotels[0]
    assert.equal(publicHotel.heating, 'Centralised heating')
    assert.equal(publicHotel.hotColdAc, false)
    assert.deepEqual(publicHotel.heatingSystems, ['Centralised heating'])
    const several = { ...input, heating: 'Room heaters', heatingSystems: ['Hot & cold AC', 'Room heaters', 'Electric blanket'], hotColdAc: true }
    assert.equal((await hotelRequest(DB, bucket, 'POST', several, { handler: onHotelUpdateRequest, auth: { accessCode: receipt.accessCode, version: 4 }, photos: [] })).status, 200)
    assert.deepEqual((await (await lookup()).json()).hotel.heatingSystems, ['Hot & cold AC', 'Room heaters', 'Electric blanket'])
    assert.equal(hotelSubmissionSchema.safeParse({ ...input, hotColdAc: 'yes' }).success, false)
    for (const heating of ['Centralised heating', 'Room heaters', 'No heating']) assert.equal(hotelSubmissionSchema.safeParse({ ...input, heating }).success, true)
  } finally { DB.sqlite.close() }
})

test('hotel extra bed charge is saved by owners, reviewed by admins and published', async () => {
  const DB = database(), bucket = hotelBucket()
  try {
    const input = { ...hotelPayload(), extraBedPrice: 800 }
    const registered = await hotelRequest(DB, bucket, 'POST', input)
    assert.equal(registered.status, 201)
    const receipt = await registered.json()
    const lookup = () => hotelRequest(DB, bucket, 'POST', { identifier: receipt.hotelId, accessCode: receipt.accessCode }, { lookup: true })
    assert.equal((await (await lookup()).json()).hotel.extraBedPrice, 800)
    const login = await access(DB, { action: 'admin-login', code: '123456789012345678901234567890123456789012345678' })
    const Cookie = login.headers.get('Set-Cookie').split(';')[0]
    assert.equal((await hotelRequest(DB, bucket, 'PATCH', { id: input.id, version: 0, status: 'approved', ownerNote: '', price: input.price, extraBedPrice: 700 }, { headers: { Cookie } })).status, 200)
    const published = (await (await hotelRequest(DB, bucket, 'GET')).json()).hotels[0]
    assert.equal(published.extraBedPrice, undefined)
    assert.equal(published.extraBedAvailable, true)
    assert.equal((await (await hotelRequest(DB, bucket, 'GET', undefined, { query: '?scope=admin', headers: { Cookie } })).json()).hotels[0].extraBedPrice, 700)
    assert.equal(hotelSubmissionSchema.safeParse({ ...input, extraBedPrice: -1 }).success, false)
  } finally { DB.sqlite.close() }
})

test('hotel room discount rounds to whole rupees, including half-up boundaries, without changing package rounding', async () => {
  for (const [price, expected] of [[2320, 1786], [37, 28], [50, 39], [63, 49], [3771, 2904]]) assert.equal(discountedHotelRoomPrice(price), expected)
  const DB = database(), bucket = hotelBucket()
  try {
    const input = { ...hotelPayload(), price: 1600 }
    assert.equal((await hotelRequest(DB, bucket, 'POST', input)).status, 201)
    DB.sqlite.prepare("UPDATE hotel_registrations SET status = 'approved' WHERE id = ?").run(input.id)
    const hotel = (await (await hotelRequest(DB, bucket, 'GET')).json()).hotels[0]
    assert.equal(hotel.price, 0)
    assert.equal(hotel.originalPrice, undefined)
    assert.equal(hotel.hotColdAc, false)
  } finally { DB.sqlite.close() }
})

test('hotel prices add 50% then apply default 23% off, ignoring legacy GST without changing private rates or cabs', async () => {
  const DB = database(), bucket = hotelBucket()
  try {
    const input = { ...hotelPayload(), price: 2000, roomRates: [{ roomType: 'Standard', count: 2, price: 2000 }, { roomType: 'Family', count: 1, price: 4000 }], totalRooms: 3, roomTypes: ['Standard (2 rooms)', 'Family (1 room)'], mealPlan: 'Room only', breakfastPrice: 200, dinnerPrice: 300 }
    assert.equal((await hotelRequest(DB, bucket, 'POST', input)).status, 201)
    DB.sqlite.prepare("UPDATE hotel_registrations SET status = 'approved' WHERE id = ?").run(input.id)
    const stored = JSON.parse(DB.sqlite.prepare('SELECT details_json FROM hotel_registrations WHERE id = ?').get(input.id).details_json)
    DB.sqlite.prepare('UPDATE hotel_registrations SET details_json = ? WHERE id = ?').run(JSON.stringify({ ...stored, gstPercent: 18 }), input.id)
    const hotel = (await (await hotelRequest(DB, bucket, 'GET')).json()).hotels[0]
    assert.equal(hotel.price, 0)
    assert.equal(hotel.originalPrice, undefined)
    assert.equal(hotel.discountPercent, undefined)
    assert.equal(hotel.gstPercent, undefined)
    assert.deepEqual(hotel.roomRates.map(({ price, originalPrice }) => [price, originalPrice]), [[0, undefined], [0, undefined]])
    assert.equal(hotel.breakfastPrice, undefined)
    assert.equal(hotel.dinnerPrice, undefined)
    assert.equal(hotel.mealOptionsAvailable, true)
    const privateRow = DB.sqlite.prepare('SELECT price, details_json FROM hotel_registrations WHERE id = ?').get(input.id)
    assert.equal(privateRow.price, 2000)
    assert.equal(JSON.parse(privateRow.details_json).roomRates[1].price, 4000)
    assert.equal(tourPackages.find(({ id }) => id === 'deluxe').price, 16400)
    assert.equal(tourPackages.find(({ id }) => id === 'deluxe').originalPrice, 21298.70)
    assert.equal(tourPackages.find(({ id }) => id === 'classic').price, 22500)
    assert.equal(tourPackages.find(({ id }) => id === 'classic').originalPrice, 29220.78)
    assert.equal(tourPackages.find(({ id }) => id === 'premium').price, 32000)
    assert.equal(tourPackages.find(({ id }) => id === 'premium').originalPrice, 41558.44)
    assert.equal(tourPackages.find(({ id }) => id === 'luxury').price, 42500)
    assert.equal(tourPackages.find(({ id }) => id === 'luxury').originalPrice, 55194.81)
    for (const [price, expected] of [[2, 1.54], [146, 112.42], [3771, 2903.67], [1450000, 1116500]]) assert.equal(discountedHotelPackagePrice(price), expected)
    assert.deepEqual(rentalCars.map(({ price }) => price), [2000, 2500, 3500, 3500, 3800, 4000, 5000, 6000, 6500])
    DB.sqlite.exec('DROP TABLE pricing_settings')
    const independent = await hotelRequest(DB, bucket, 'GET')
    assert.equal(independent.status, 503)
    assert.equal((await independent.json()).debug_error, undefined)
  } finally { DB.sqlite.close() }
})

test('admin discount starts at 23%, persists securely and changes public hotel rates without altering partner rates', async () => {
  const DB = database(), bucket = hotelBucket()
  try {
    const env = { DB, ENQUIRY_ACCESS_SECRET: 'test-secret-with-more-than-thirty-two-characters', ENQUIRY_ADMIN_CODE_HASH: await hashText('123456789012345678901234567890123456789012345678') }
    const request = (method = 'GET', data, headers = {}) => onPricingRequest({ env, request: new Request('https://avelof.test/api/pricing', { method, headers: { Origin: 'https://avelof.test', ...(data ? { 'Content-Type': 'application/json' } : {}), ...headers }, ...(data ? { body: JSON.stringify(data) } : {}) }) })
    let settings = await (await request()).json()
    assert.deepEqual(settings, { discountPercent: 23, version: 1 })
    assert.equal((await request('PATCH', { discountPercent: 20, version: 1 })).status, 401)
    const login = await access(DB, { action: 'admin-login', code: '123456789012345678901234567890123456789012345678' })
    const Cookie = login.headers.get('Set-Cookie').split(';')[0]
    assert.equal((await request('PATCH', { discountPercent: 20, version: 1 }, { Cookie, Origin: 'https://other.test' })).status, 403)
    for (const discountPercent of [-1, 101, 2.345, '23', null]) assert.equal((await request('PATCH', { discountPercent, version: 1 }, { Cookie })).status, 400)
    const input = { ...hotelPayload(), price: 2000, mealPlan: 'Room only', breakfastPrice: 200, dinnerPrice: 300 }
    assert.equal((await hotelRequest(DB, bucket, 'POST', input)).status, 201)
    DB.sqlite.prepare("UPDATE hotel_registrations SET status = 'approved' WHERE id = ?").run(input.id)
    for (const percent of [20, 12.5, 0, 100, 23]) {
      const saved = await request('PATCH', { discountPercent: percent, version: settings.version }, { Cookie })
      assert.equal(saved.status, 200)
      assert.ok(saved.headers.get('Cache-Control').includes('no-store'))
      settings = await saved.json()
      assert.deepEqual(await (await request()).json(), settings)
      const hotel = (await (await hotelRequest(DB, bucket, 'GET')).json()).hotels[0]
      assert.equal(hotel.price, 0)
      assert.equal(hotel.discountPercent, undefined)
      assert.equal(hotel.breakfastPrice, undefined)
      assert.equal(DB.sqlite.prepare('SELECT price FROM hotel_registrations WHERE id = ?').get(input.id).price, 2000)
    }
    assert.equal((await request('PATCH', { discountPercent: 20, version: 1 }, { Cookie })).status, 409)
    DB.sqlite.exec('DROP TABLE pricing_settings')
    assert.equal((await request()).status, 503)
  } finally { DB.sqlite.close() }
})

test('historical hotel tax labels remain readable without altering prices', async () => {
  const DB = database(), bucket = hotelBucket()
  try {
    for (const taxDetails of ['Taxes included', 'Taxes extra', 'All taxes included']) {
      const parsed = hotelSubmissionSchema.parse({ ...hotelPayload(), taxDetails })
      assert.equal(parsed.taxDetails, taxDetails)
    }
    const input = hotelPayload()
    const registered = await hotelRequest(DB, bucket, 'POST', input)
    const receipt = await registered.json()
    const row = DB.sqlite.prepare('SELECT details_json FROM hotel_registrations WHERE id = ?').get(input.id)
    DB.sqlite.prepare('UPDATE hotel_registrations SET details_json = ? WHERE id = ?').run(JSON.stringify({ ...JSON.parse(row.details_json), taxDetails: 'Taxes extra' }), input.id)
    const owner = await hotelRequest(DB, bucket, 'POST', { identifier: receipt.hotelId, accessCode: receipt.accessCode }, { lookup: true })
    assert.equal((await owner.json()).hotel.taxDetails, 'Taxes extra')
    DB.sqlite.prepare("UPDATE hotel_registrations SET status = 'approved' WHERE id = ?").run(input.id)
    const hotel = (await (await hotelRequest(DB, bucket, 'GET')).json()).hotels[0]
    assert.equal(hotel.taxDetails, 'Taxes extra')
    assert.equal(hotel.gstPercent, undefined)
    assert.equal(hotel.price, 0)
  } finally { DB.sqlite.close() }
})

test('removed hotel GST controls cannot be set by owner or admin', async () => {
  const DB = database(), bucket = hotelBucket()
  try {
    const input = { ...hotelPayload(), mealPlan: 'Room only', breakfastPrice: 200, dinnerPrice: 300 }
    assert.equal(hotelSubmissionSchema.safeParse({ ...input, gstPercent: 0 }).success, false)
    const receipt = await (await hotelRequest(DB, bucket, 'POST', input)).json()
    const login = await access(DB, { action: 'admin-login', code: '123456789012345678901234567890123456789012345678' })
    const Cookie = login.headers.get('Set-Cookie').split(';')[0]
    const moderate = (gstPercent, headers = { Cookie }) => hotelRequest(DB, bucket, 'PATCH', {
      id: input.id, version: 0, status: 'approved', price: input.price, ownerNote: '', gstPercent,
    }, { headers })
    assert.equal((await moderate(5, {})).status, 401)
    for (const value of [-1, 29, 1.234, '5', 5, 18, 0, null]) assert.equal((await moderate(value)).status, 400)
    const update = (data) => hotelRequest(DB, bucket, 'POST', data, { handler: onHotelUpdateRequest, photos: [], auth: { version: 0, accessCode: receipt.accessCode } })
    assert.equal((await update({ ...input, gstPercent: 0 })).status, 400)
    assert.equal((await update(input)).status, 200)
    const owner = (await (await hotelRequest(DB, bucket, 'POST', { identifier: receipt.hotelId, accessCode: receipt.accessCode }, { lookup: true })).json()).hotel
    assert.equal(owner.gstPercent, undefined)
    assert.equal(owner.status, 'pending')
  } finally { DB.sqlite.close() }
})

test('new and legacy hotel categories persist through registration, owner lookup and approved listings', async () => {
  for (const exactLocation of ['', '   ', 'x'.repeat(121)]) {
    assert.equal(hotelSubmissionSchema.safeParse({ ...hotelPayload(), exactLocation }).success, false)
  }
  assert.equal(hotelSubmissionSchema.safeParse(hotelPayload()).success, true)
  assert.deepEqual(hotelCategories, ['Comfort - 2-star', 'Classic - 3-star', 'Premium - 3-star', 'Classic - 4-star', 'Premium - 4-star', 'Luxury - 5-star'])
  for (const category of [...hotelCategories, ...legacyHotelCategories]) {
    const DB = database()
    const bucket = hotelBucket()
    try {
      const input = { ...hotelPayload(), category, exactLocation: category === 'Diamond' ? 'Near the gondola' : 'Tangmarg' }
      const response = await hotelRequest(DB, bucket, 'POST', input)
      assert.equal(response.status, 201)
      const receipt = await response.json()
      const stored = DB.sqlite.prepare('SELECT details_json FROM hotel_registrations WHERE id = ?').get(input.id)
      assert.equal(JSON.parse(stored.details_json).category, category)
      assert.equal(JSON.parse(stored.details_json).exactLocation, input.exactLocation)
      const lookup = await hotelRequest(DB, bucket, 'POST', { identifier: receipt.hotelId, accessCode: receipt.accessCode }, { lookup: true })
      const owner = (await lookup.json()).hotel
      assert.equal(owner.category, category)
      assert.equal(owner.exactLocation, input.exactLocation)
      DB.sqlite.prepare("UPDATE hotel_registrations SET status = 'approved' WHERE id = ?").run(input.id)
      const listing = await hotelRequest(DB, bucket, 'GET')
      const published = (await listing.json()).hotels[0]
      assert.equal(published.category, category)
      assert.equal(published.exactLocation, input.exactLocation)
    } finally { DB.sqlite.close() }
  }
})

test('hotel registration persists photos, unique private contact and a stable receipt without publishing before approval', async () => {
  const DB = database()
  const bucket = hotelBucket()
  try {
    assert.equal(validHotelJpeg(testHotelJpeg), true)
    const input = hotelPayload()
    input.id = input.id.toUpperCase()
    const response = await hotelRequest(DB, bucket, 'POST', input, { photos: Array(5).fill(testHotelJpeg) })
    assert.equal(response.status, 201)
    const receipt = await response.json()
    assert.equal(receipt.saved, true)
    assert.equal(receipt.id, input.id.toLowerCase())
    assert.equal(receipt.status, 'pending')
    assert.equal(receipt.hotelId, 'AVELOF_HTL_10001GLM')
    const storedHotel = DB.sqlite.prepare('SELECT phone, details_json FROM hotel_registrations WHERE id = ?').get(receipt.id)
    assert.equal(receipt.accessCode, hotelAccessCode(storedHotel))
    assert.equal(photoCount(DB), 5)
    const retry = await hotelRequest(DB, bucket, 'POST', input, { photos: Array(5).fill(testHotelJpeg) })
    assert.equal(retry.status, 200)
    assert.deepEqual(await retry.json(), receipt)
    assert.equal(photoCount(DB), 5)
    const duplicate = await hotelRequest(DB, bucket, 'POST', { ...input, id: crypto.randomUUID(), phone: '9876543210' })
    assert.equal(duplicate.status, 409)
    assert.equal(photoCount(DB), 5)
    assert.equal((await (await hotelRequest(DB, bucket, 'GET')).json()).total, 0)
    const lookup = await hotelRequest(DB, bucket, 'POST', { identifier: input.phone, accessCode: receipt.accessCode }, { lookup: true })
    assert.equal(lookup.status, 200)
    const owner = (await lookup.json()).hotel
    assert.equal(owner.status, 'pending')
    assert.equal(owner.phone, '9876543210')
    assert.equal(owner.contactName, input.contactName)
    assert.equal(owner.version, 0)
    assert.equal(owner.submittedPrice, undefined)
    assert.equal(owner.ownerNote, undefined)
    assert.equal(owner.photos, undefined)
    assert.equal(owner.accessCode, undefined)
    assert.equal(owner.payload_hash, undefined)
    for (const identifier of ['9876543210', '98765 43210', '919876543210', '+91 9876543210', receipt.hotelId]) {
      const response = await hotelRequest(DB, bucket, 'POST', { identifier, accessCode: receipt.accessCode.toLowerCase() }, { lookup: true })
      assert.equal(response.status, 200, `Hotel lookup accepts ${identifier}`)
      assert.equal((await response.json()).hotel.id, receipt.id)
    }
    const legacyId = `AVELOF_HTL_${receipt.id.replaceAll('-', '').toUpperCase()}`
    assert.equal((await hotelRequest(DB, bucket, 'POST', { identifier: legacyId, accessCode: receipt.accessCode }, { lookup: true })).status, 200)
    const srinagar = { ...hotelPayload(), id: crypto.randomUUID(), phone: '9876543211', location: 'Srinagar' }
    const srinagarReceipt = await (await hotelRequest(DB, bucket, 'POST', srinagar)).json()
    assert.equal(srinagarReceipt.hotelId, 'AVELOF_HTL_10002SRG')
    assert.equal((await hotelRequest(DB, bucket, 'POST', { identifier: receipt.hotelId, accessCode: 'WRNG0000' }, { lookup: true })).status, 404)
    assert.equal((await hotelRequest(DB, bucket, 'GET', undefined, { query: '?scope=admin' })).status, 401)
  } finally { DB.sqlite.close() }
})

test('hotel moderation publishes edited prices only with owner auth and hides photos again on rejection', async () => {
  const DB = database()
  const bucket = hotelBucket()
  try {
    const input = hotelPayload()
    const receipt = await (await hotelRequest(DB, bucket, 'POST', input, { photos: Array(5).fill(testHotelJpeg) })).json()
    const edit = { id: input.id, version: 0, status: 'approved', price: 3900.25, ownerNote: 'Approved at the agreed rate.' }
    assert.equal((await hotelRequest(DB, bucket, 'PATCH', edit)).status, 401)
    const login = await access(DB, { action: 'admin-login', code: '123456789012345678901234567890123456789012345678' })
    const Cookie = login.headers.get('Set-Cookie').split(';')[0]
    const photoEnv = { DB, ENQUIRY_ACCESS_SECRET: 'test-secret-with-more-than-thirty-two-characters', ENQUIRY_ADMIN_CODE_HASH: await hashText('123456789012345678901234567890123456789012345678') }
    const photoRequest = (headers = {}, method = 'GET', index = '0') => onHotelImageRequest({ request: new Request(`https://avelof.test/api/hotel-images/${input.id}/${index}`, { headers, method }), params: { id: input.id, index }, env: photoEnv })
    assert.equal((await photoRequest()).status, 404)
    assert.equal((await photoRequest({ Cookie })).status, 200)
    assert.equal((await hotelRequest(DB, bucket, 'PATCH', edit, { headers: { Cookie, Origin: 'https://other.test' } })).status, 403)
    assert.equal((await hotelRequest(DB, bucket, 'PATCH', edit, { headers: { Cookie } })).status, 200)
    assert.equal((await hotelRequest(DB, bucket, 'PATCH', edit, { headers: { Cookie } })).status, 409)
    const feed = (await (await hotelRequest(DB, bucket, 'GET')).json()).hotels
    assert.equal(feed.length, 1)
    assert.equal(feed[0].photos.length, 5)
    assert.equal(feed[0].price, 0)
    assert.equal(feed[0].originalPrice, undefined)
    assert.equal(feed[0].pricesOnRequest, true)
    assert.equal(feed[0].breakfastPrice, undefined)
    assert.equal(feed[0].dinnerPrice, undefined)
    assert.equal(feed[0].extraBedPrice, undefined)
    assert.equal(feed[0].hotelId, receipt.hotelId)
    for (const key of ['phone', 'contactName', 'ownerNote', 'payload_hash', 'photo_keys_json', 'accessCode', 'version']) assert.equal(feed[0][key], undefined)
    const image = await photoRequest()
    assert.equal(image.status, 200)
    assert.equal(image.headers.get('Content-Type'), 'image/jpeg')
    assert.equal(image.headers.get('Cache-Control'), 'private, no-store')
    assert.deepEqual(Buffer.from(await image.arrayBuffer()), testHotelJpeg)
    assert.equal((await photoRequest({}, 'GET', '4')).status, 200)
    assert.equal((await photoRequest({}, 'GET', '5')).status, 404)
    assert.equal((await photoRequest({}, 'HEAD')).status, 200)
    assert.equal((await (await photoRequest({}, 'HEAD')).arrayBuffer()).byteLength, 0)
    assert.equal((await hotelRequest(DB, bucket, 'PATCH', { ...edit, version: 1, status: 'rejected', ownerNote: 'Please contact us.' }, { headers: { Cookie } })).status, 200)
    assert.equal((await (await hotelRequest(DB, bucket, 'GET')).json()).total, 0)
    assert.equal((await photoRequest()).status, 404)
    assert.equal((await photoRequest({}, 'GET', '4')).status, 404)
    const owner = (await (await hotelRequest(DB, bucket, 'POST', { identifier: receipt.hotelId, accessCode: receipt.accessCode }, { lookup: true })).json()).hotel
    assert.equal(owner.status, 'rejected')
    assert.equal(owner.price, edit.price)
    assert.equal(owner.ownerNote, undefined)
    assert.equal(owner.phone, '9876543210')
    assert.equal(owner.contactName, input.contactName)
  } finally { DB.sqlite.close() }
})

test('hotel self-edits require private credentials, hide published details, preserve identity and need reapproval', async () => {
  const DB = database(), bucket = hotelBucket()
  try {
    const input = hotelPayload()
    const receipt = await (await hotelRequest(DB, bucket, 'POST', input)).json()
    DB.sqlite.prepare("UPDATE hotel_registrations SET status = 'approved' WHERE id = ?").run(input.id)
    DB.sqlite.prepare("INSERT INTO reviews (id, reviewer_name, experience, rating, review_text, publication_consent, payload_hash, status, hotel_id) VALUES (?, 'Guest', 'Hotel stay', 5, 'Hotel review', 1, 'edit-review', 'published', ?)").run(crypto.randomUUID(), receipt.hotelId)
    const edited = { ...input, name: 'Updated Valley Hotel', location: 'Srinagar', phone: '9123456789', price: 5200 }
    const auth = { version: 0, accessCode: receipt.accessCode }
    const update = (data = edited, options = {}) => hotelRequest(DB, bucket, 'POST', data, { handler: onHotelUpdateRequest, photos: [], auth, ...options })
    assert.equal((await update(edited, { auth: { ...auth, accessCode: 'NOPE1234' } })).status, 404)
    assert.equal((await update(edited, { headers: { Origin: 'https://other.test' } })).status, 403)
    assert.equal((await update({ ...edited, status: 'approved' })).status, 400)
    assert.equal((await update(edited, { auth: { ...auth, version: 3 } })).status, 409)
    const before = DB.sqlite.prepare('SELECT photo_keys_json FROM hotel_registrations WHERE id = ?').get(input.id)
    const saved = await update()
    assert.equal(saved.status, 200)
    const updatedReceipt = await saved.json()
    assert.equal(updatedReceipt.hotelId, receipt.hotelId)
    assert.equal(updatedReceipt.status, 'pending')
    assert.notEqual(updatedReceipt.accessCode, receipt.accessCode)
    const row = DB.sqlite.prepare('SELECT * FROM hotel_registrations WHERE id = ?').get(input.id)
    assert.equal(row.version, 1)
    assert.equal(row.photo_keys_json, before.photo_keys_json)
    assert.equal(row.price, 5200)
    assert.equal(row.phone, edited.phone)
    assert.equal(row.owner_note, '')
    assert.equal((await (await hotelRequest(DB, bucket, 'GET')).json()).total, 0)
    assert.equal(DB.sqlite.prepare('SELECT count(*) AS total FROM reviews WHERE hotel_id = ?').get(receipt.hotelId).total, 1)
    assert.equal(photoCount(DB), 1)
    assert.deepEqual(await (await update()).json(), updatedReceipt)
    assert.equal(DB.sqlite.prepare('SELECT version FROM hotel_registrations WHERE id = ?').get(input.id).version, 1)
    assert.equal((await hotelRequest(DB, bucket, 'POST', { identifier: receipt.hotelId, accessCode: receipt.accessCode }, { lookup: true })).status, 404)
    const owner = (await (await hotelRequest(DB, bucket, 'POST', { identifier: receipt.hotelId, accessCode: updatedReceipt.accessCode }, { lookup: true })).json()).hotel
    assert.equal(owner.contactName, input.contactName)
    assert.equal(owner.version, 1)
    const login = await access(DB, { action: 'admin-login', code: '123456789012345678901234567890123456789012345678' })
    const Cookie = login.headers.get('Set-Cookie').split(';')[0]
    assert.equal((await hotelRequest(DB, bucket, 'PATCH', { id: input.id, version: 0, status: 'approved', price: 5200, ownerNote: '' }, { headers: { Cookie } })).status, 409)
    assert.equal((await hotelRequest(DB, bucket, 'PATCH', { id: input.id, version: 1, status: 'approved', price: 5200, ownerNote: '' }, { headers: { Cookie } })).status, 200)
    const published = (await (await hotelRequest(DB, bucket, 'GET')).json()).hotels[0]
    assert.equal(published.name, edited.name)
    assert.equal(published.phone, undefined)
    assert.equal(published.contactName, undefined)
    assert.equal(published.version, undefined)
  } finally { DB.sqlite.close() }
})

test('hotel self-edits replace photos safely and reject invalid, duplicate-phone and failed updates', async () => {
  const DB = database(), bucket = hotelBucket()
  try {
    const input = hotelPayload()
    const receipt = await (await hotelRequest(DB, bucket, 'POST', input)).json()
    await hotelRequest(DB, bucket, 'POST', { ...hotelPayload(), id: crypto.randomUUID(), phone: '9123456789' })
    const auth = { version: 0, accessCode: receipt.accessCode }
    const options = { handler: onHotelUpdateRequest, auth, photos: [], headers: { 'CF-Connecting-IP': '192.0.2.31' } }
    assert.equal((await hotelRequest(DB, bucket, 'POST', { ...input, phone: '9123456789' }, options)).status, 409)
    assert.equal((await hotelRequest(DB, bucket, 'POST', input, { ...options, photos: [Buffer.from('bad')] })).status, 400)
    assert.equal((await hotelRequest(DB, bucket, 'POST', input, { ...options, photos: Array(6).fill(testHotelJpeg) })).status, 400)
    const failed = await hotelRequest(failingPhotoDatabase(DB, 2), bucket, 'POST', input, { ...options, photos: [testHotelJpeg, testHotelJpeg] })
    assert.equal(failed.status, 503)
    assert.equal(photoCount(DB), 2)
    assert.equal(DB.sqlite.prepare('SELECT version FROM hotel_registrations WHERE id = ?').get(input.id).version, 0)
    const tasks = []
    assert.equal((await hotelRequest(DB, bucket, 'POST', input, { ...options, photos: [testHotelJpeg, testHotelJpeg], waitUntil: (promise) => tasks.push(promise) })).status, 200)
    await Promise.all(tasks)
    assert.equal(photoCount(DB), 3)
    assert.equal(JSON.parse(DB.sqlite.prepare('SELECT photo_keys_json FROM hotel_registrations WHERE id = ?').get(input.id).photo_keys_json).length, 2)
  } finally { DB.sqlite.close() }
})

for (const kind of ['hotel', 'driver']) {
  test(`${kind} private updates reject races and preserve committed photos after an uncertain database response`, async () => {
    const DB = database(), bucket = hotelBucket()
    try {
      const input = kind === 'hotel' ? hotelPayload() : driverPayload()
      const request = kind === 'hotel' ? hotelRequest : driverRequest
      const receipt = await (await request(DB, bucket, 'POST', input)).json()
      const { id, ...driverDetails } = input
      const details = kind === 'hotel' ? input : driverDetails
      const table = `${kind}_registrations`
      const auth = { version: 0, accessCode: receipt.accessCode, ...(kind === 'driver' ? { identifier: receipt.driverId } : {}) }
      const options = { auth, photos: [testHotelJpeg], ...(kind === 'hotel' ? { handler: onHotelUpdateRequest } : {}) }
      let race = true
      const concurrent = {
        prepare(sql) {
          const statement = DB.prepare(sql)
          if (!sql.startsWith(`UPDATE ${table} SET phone =`)) return statement
          return {
            bind(...values) {
              const bound = statement.bind(...values)
              return {
                async first() {
                  if (race) DB.sqlite.prepare(`UPDATE ${table} SET version = version + 1 WHERE id = ?`).run(id)
                  const row = await bound.first()
                  if (!race) throw new Error('Synthetic response lost after commit')
                  return row
                },
              }
            },
          }
        },
      }
      assert.equal((await request(concurrent, bucket, 'POST', details, options)).status, 409)
      assert.equal(photoCount(DB), 1)
      assert.equal(DB.sqlite.prepare(`SELECT version FROM ${table} WHERE id = ?`).get(id).version, 1)
      race = false
      options.auth.version = 1
      const uncertain = await request(concurrent, bucket, 'POST', details, options)
      assert.equal(uncertain.status, 503)
      const row = DB.sqlite.prepare(`SELECT photo_keys_json, version, status FROM ${table} WHERE id = ?`).get(id)
      assert.equal(row.version, 2)
      assert.equal(row.status, 'pending')
      const key = JSON.parse(row.photo_keys_json)[0]
      assert.ok(DB.sqlite.prepare('SELECT photo_key FROM registration_photos WHERE photo_key = ?').get(key))
      const retry = await request(DB, bucket, 'POST', details, options)
      assert.equal(retry.status, 200)
      assert.equal((await retry.json()).status, 'pending')
      assert.equal(DB.sqlite.prepare(`SELECT version FROM ${table} WHERE id = ?`).get(id).version, 2)
    } finally { DB.sqlite.close() }
  })
  test(`${kind} edit attempts share the private lookup rate limit`, async () => {
    const DB = database(), bucket = hotelBucket()
    try {
      const input = kind === 'hotel' ? hotelPayload() : driverPayload()
      const request = kind === 'hotel' ? hotelRequest : driverRequest
      const receipt = await (await request(DB, bucket, 'POST', input)).json()
      const { id, ...driverDetails } = input
      void id
      const details = kind === 'hotel' ? input : driverDetails
      const auth = { version: 0, accessCode: 'NOPE1234', ...(kind === 'driver' ? { identifier: receipt.driverId } : {}) }
      const options = { auth, photos: [], headers: { 'CF-Connecting-IP': '192.0.2.61' }, ...(kind === 'hotel' ? { handler: onHotelUpdateRequest } : {}) }
      for (let attempt = 0; attempt < 10; attempt++) assert.equal((await request(DB, bucket, 'POST', details, options)).status, 404)
      assert.equal((await request(DB, bucket, 'POST', details, options)).status, 429)
    } finally { DB.sqlite.close() }
  })
}

test('admin can permanently delete hotel and driver registrations with their photos and linked reviews', async () => {
  const DB = database(), bucket = hotelBucket()
  try {
    const hotel = hotelPayload()
    const driver = driverPayload()
    const hotelReceipt = await (await hotelRequest(DB, bucket, 'POST', hotel, { photos: [testHotelJpeg, testHotelJpeg] })).json()
    const driverReceipt = await (await driverRequest(DB, bucket, 'POST', driver)).json()
    DB.sqlite.prepare("INSERT INTO reviews (id, reviewer_name, experience, rating, review_text, publication_consent, payload_hash, status, hotel_id) VALUES (?, 'Guest', 'Hotel stay', 5, 'Hotel review', 1, 'hotel-review', 'published', ?)").run(crypto.randomUUID(), hotelReceipt.hotelId)
    DB.sqlite.prepare("INSERT INTO reviews (id, reviewer_name, experience, rating, review_text, publication_consent, payload_hash, status, driver_id) VALUES (?, 'Guest', 'Driver trip', 5, 'Driver review', 1, 'driver-review', 'published', ?)").run(crypto.randomUUID(), driverReceipt.driverId)
    assert.equal(photoCount(DB), 3)

    const login = await access(DB, { action: 'admin-login', code: '123456789012345678901234567890123456789012345678' })
    const Cookie = login.headers.get('Set-Cookie').split(';')[0]
    const hotelDeletion = { id: hotel.id, version: 0 }
    assert.equal((await hotelRequest(DB, bucket, 'DELETE', hotelDeletion)).status, 401)
    assert.equal((await hotelRequest(DB, bucket, 'DELETE', hotelDeletion, { headers: { Cookie, Origin: 'https://other.test' } })).status, 403)
    assert.equal((await hotelRequest(DB, bucket, 'DELETE', { ...hotelDeletion, version: 1 }, { headers: { Cookie } })).status, 409)
    assert.deepEqual(await (await hotelRequest(DB, bucket, 'DELETE', hotelDeletion, { headers: { Cookie } })).json(), { deleted: true, id: hotel.id })
    assert.equal(DB.sqlite.prepare('SELECT count(*) AS total FROM hotel_registrations').get().total, 0)
    assert.equal(DB.sqlite.prepare('SELECT count(*) AS total FROM reviews WHERE hotel_id = ?').get(hotelReceipt.hotelId).total, 0)
    assert.equal(photoCount(DB), 1)

    const driverDeletion = { id: driver.id, version: 0 }
    assert.deepEqual(await (await driverRequest(DB, bucket, 'DELETE', driverDeletion, { headers: { Cookie } })).json(), { deleted: true, id: driver.id })
    assert.equal(DB.sqlite.prepare('SELECT count(*) AS total FROM driver_registrations').get().total, 0)
    assert.equal(DB.sqlite.prepare('SELECT count(*) AS total FROM driver_reference_numbers').get().total, 0)
    assert.equal(DB.sqlite.prepare('SELECT count(*) AS total FROM reviews WHERE driver_id = ?').get(driverReceipt.driverId).total, 0)
    assert.equal(photoCount(DB), 0)
    assert.equal((await driverRequest(DB, bucket, 'DELETE', driverDeletion, { headers: { Cookie } })).status, 409)
  } finally { DB.sqlite.close() }
})

test('hotel JPEG validation accepts 1920px and 1 MB boundaries but rejects larger images', () => {
  const frame = testHotelJpeg.indexOf(Buffer.from([0xff, 0xc0]))
  assert.ok(frame > 0)
  const image = Buffer.from(testHotelJpeg)
  image.writeUInt16BE(1920, frame + 5)
  image.writeUInt16BE(1920, frame + 7)
  assert.equal(validHotelJpeg(image), true)
  image.writeUInt16BE(1921, frame + 7)
  assert.equal(validHotelJpeg(image), false)
  const padded = Buffer.concat([testHotelJpeg.subarray(0, -2), Buffer.alloc(hotelPhotoLimit - testHotelJpeg.length), testHotelJpeg.subarray(-2)])
  assert.equal(validHotelJpeg(padded), true)
  assert.equal(validHotelJpeg(Buffer.concat([padded.subarray(0, -2), Buffer.alloc(1), padded.subarray(-2)])), false)
})

test('hotel validation enforces dropdowns, consent, pricing and image limits', async () => {
  const DB = database()
  const bucket = hotelBucket()
  try {
    for (const change of [{ publicationConsent: false }, { location: 'Unknown' }, { category: 'Six star' }, { phone: '123' }, { price: 0 }, { price: 4.123 }, { highlights: [] }, { website: 'spam' }, { heating: '' }, { checkIn: '25:00' }]) {
      assert.equal((await hotelRequest(DB, bucket, 'POST', { ...hotelPayload(), ...change })).status, 400)
      DB.sqlite.exec('DELETE FROM enquiry_access_limits')
    }
    for (const options of [{ photos: [] }, { photos: Array(6).fill(testHotelJpeg) }, { photos: [Buffer.from('not an image')] }, { photoType: 'image/svg+xml' }]) {
      assert.equal((await hotelRequest(DB, bucket, 'POST', hotelPayload(), options)).status, 400)
      DB.sqlite.exec('DELETE FROM enquiry_access_limits')
    }
    assert.equal((await hotelRequest(DB, bucket, 'POST', hotelPayload(), { photos: [Buffer.alloc(hotelUploadLimit + 1)] })).status, 413)
    assert.equal((await hotelRequest(DB, bucket, 'POST', hotelPayload(), { headers: { Origin: 'https://other.test' } })).status, 403)
    assert.equal(photoCount(DB), 0)
    assert.equal(DB.sqlite.prepare('SELECT count(*) AS total FROM hotel_registrations').get().total, 0)
  } finally { DB.sqlite.close() }
})

test('hotel upload failure cleans up only its own images and never confirms storage', async () => {
  const DB = database()
  const bucket = hotelBucket()
  try {
    const response = await hotelRequest(failingPhotoDatabase(DB, 2), bucket, 'POST', hotelPayload(), { photos: [testHotelJpeg, testHotelJpeg] })
    assert.equal(response.status, 503)
    assert.equal((await response.json()).saved, undefined)
    assert.equal(photoCount(DB), 0)
    assert.equal(DB.sqlite.prepare('SELECT count(*) AS total FROM hotel_registrations').get().total, 0)
    assert.equal((await hotelRequest(undefined, undefined, 'POST', hotelPayload())).status, 503)
  } finally { DB.sqlite.close() }
})
test('approved registered hotel selections are preserved in masked enquiry summaries without echoing arbitrary text', async () => {
  const DB = database()
  const bucket = hotelBucket()
  try {
    const input = hotelPayload()
    const receipt = await (await hotelRequest(DB, bucket, 'POST', input)).json()
    DB.sqlite.prepare("UPDATE hotel_registrations SET status = 'approved' WHERE id = ?").run(input.id)
    const booking = payload('hotel')
    booking.fields.preferredStay = `${input.name} (${receipt.hotelId})`
    const saved = await (await send(DB, booking)).json()
    const lookup = await access(DB, { action: 'booking-summary', reference: saved.reference })
    const result = await lookup.json()
    assert.equal(result.booking.bookingDetails.name, booking.fields.preferredStay)
    assert.equal(JSON.stringify(result).includes(input.contactName), false)
    const injection = 'Private contact details'
    DB.sqlite.prepare('UPDATE enquiries SET fields_json = ? WHERE public_reference = ?').run(JSON.stringify({ ...booking.fields, preferredStay: `${injection} (${receipt.hotelId})` }), saved.reference)
    const safe = await (await access(DB, { action: 'booking-summary', reference: saved.reference })).json()
    assert.equal(safe.booking.bookingDetails.name, 'Hotel selection pending')
    assert.equal(JSON.stringify(safe).includes(injection), false)
  } finally { DB.sqlite.close() }
})

test('concurrent hotel retries keep one row, one photo set and one notification', async () => {
  const DB = database()
  const bucket = hotelBucket()
  const tasks = []
  const options = { waitUntil: (task) => tasks.push(task), env: { ENQUIRY_VAPID_PUBLIC_KEY: 'test-public-key', ENQUIRY_VAPID_PRIVATE_KEY: 'test-private-key', ENQUIRY_VAPID_SUBJECT: 'mailto:info@avelof.in' } }
  try {
    const input = hotelPayload()
    const responses = await Promise.all([hotelRequest(DB, bucket, 'POST', input, options), hotelRequest(DB, bucket, 'POST', input, options)])
    assert.deepEqual(responses.map((response) => response.status).sort(), [200, 201])
    assert.equal(DB.sqlite.prepare('SELECT count(*) AS total FROM hotel_registrations').get().total, 1)
    assert.equal(photoCount(DB), 1)
    assert.equal(tasks.length, 1)
    await Promise.all(tasks)
  } finally { DB.sqlite.close() }
})

test('an uncertain hotel database insert never deletes photos referenced by a saved row', async () => {
  const DB = database()
  const bucket = hotelBucket()
  const uncertainDB = {
    prepare(sql) {
      const statement = DB.prepare(sql)
      if (!sql.startsWith('INSERT INTO hotel_registrations')) return statement
      return { bind(...values) {
        const bound = statement.bind(...values)
        return { async first() { await bound.first(); throw new Error('Database response lost after insert') } }
      } }
    },
  }
  try {
    const input = hotelPayload()
    const response = await hotelRequest(uncertainDB, bucket, 'POST', input)
    assert.equal(response.status, 503)
    assert.equal((await response.json()).saved, undefined)
    assert.equal(photoCount(DB), 1)
    assert.equal(DB.sqlite.prepare('SELECT count(*) AS total FROM hotel_registrations').get().total, 1)
    const retry = await hotelRequest(DB, bucket, 'POST', input)
    assert.equal(retry.status, 200)
    assert.equal((await retry.json()).saved, true)
    assert.equal(photoCount(DB), 1)
  } finally { DB.sqlite.close() }
})

function payload(kind = 'package') {
  return {
    reference: `AV-${crypto.randomUUID().toUpperCase()}`,
    kind,
    fields: {
      fullName: 'Test Guest', phoneNumber: '+91 9876543210', adults: '2', children: '0',
      ...(kind === 'hotel' ? { preferredStay: 'Test Hotel', checkInDate: '2027-01-10', checkOutDate: '2027-01-12' }
        : kind === 'car' ? { carRental: 'Test Cab', startDate: '2027-01-10', endDate: '2027-01-10' }
          : { packagePreference: 'Custom package', ...(kind === 'package' ? { arrivalDate: '2027-01-10', departureDate: '2027-01-12' } : {}) }),
    },
  }
}

async function send(DB, body, options = {}) {
  const request = new Request('https://avelof.test/api/enquiries', {
    method: 'POST', headers: { Origin: 'https://avelof.test', 'Content-Type': 'application/json', ...options.headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
  return onRequest({ request, env: { DB, ENQUIRY_ACCESS_SECRET: 'test-secret-with-more-than-thirty-two-characters', ...options.env }, ...(options.waitUntil ? { waitUntil: options.waitUntil } : {}) })
}

test('local trip enquiries save choices, retry safely and show a private-safe summary', async () => {
  const DB = database()
  try {
    for (const [index, preference] of ['Local trek', 'Local picnic / day trip'].entries()) {
      const body = payload('contact')
      Object.assign(body.fields, { packagePreference: preference, arrivalDate: '2099-06-01', carRental: 'Maruti Suzuki Ertiga', selectedDestinations: index ? 'Pahalgam' : 'Kashmir Great Lakes (Sonamarg)', selectedActivities: index ? 'Aru Valley' : '', customDetails: 'Pickup location: Private address\nCampfire requested: Yes, subject to permission and conditions' })
      if (index) Object.assign(body.fields, { departureDate: '2099-06-02', checkInDate: '2099-06-01', checkOutDate: '2099-06-02', tripNights: '1', preferredStay: 'Private preferred hotel (AVELOF_HTL_10001PHL)' })
      const response = await send(DB, body)
      assert.equal(response.status, 201)
      const receipt = await response.json()
      assert.equal((await send(DB, body)).status, 200)
      const row = DB.sqlite.prepare('SELECT fields_json FROM enquiries WHERE reference = ?').get(body.reference)
      assert.deepEqual(JSON.parse(row.fields_json), body.fields)
      const summary = await (await access(DB, { action: 'booking-summary', reference: receipt.reference })).json()
      assert.equal(summary.booking.bookingDetails.type, 'Local trip enquiry')
      assert.equal(summary.booking.bookingDetails.name, preference)
      assert.equal(summary.booking.bookingDetails.startDate, '2099-06-01')
      assert.equal(JSON.stringify(summary).includes('Private address'), false)
      if (index) {
        assert.equal(summary.booking.bookingDetails.endDate, '2099-06-02')
        assert.equal(JSON.stringify(summary).includes('Private preferred hotel'), false)
      }
    }
  } finally { DB.sqlite.close() }
})

test('package prices scale by selected nights with paise rounding and reject invalid durations', () => {
  for (const [price, standard, nights, expected] of [[16940, 4, 1, 4235], [16940, 4, 2, 8470], [16940, 4, 4, 16940], [16940, 4, 6, 25410], [27720, 5, 6, 33264], [100, 3, 1, 33.33]]) {
    assert.equal(packagePriceForNights(price, standard, nights), expected)
  }
  for (const [standard, nights] of [[0, 1], [4, 0], [4, -1], [4, 1.5], [NaN, 1], [4, Infinity]]) assert.throws(() => packagePriceForNights(16940, standard, nights), RangeError)
})

test('package prices do not increase seasonally and validate arrival dates', () => {
  assert.equal(packagePriceForNights(13500, 4, 4, '2026-12-05'), 13500)
  assert.equal(packagePriceForNights(13500, 4, 4, '2026-12-06'), 13500)
  assert.equal(packagePriceForNights(13500, 4, 2, '2026-12-06'), 6750)
  assert.equal(packagePriceForNights(19500, 5, 5, '2027-01-01'), 19500)
  assert.equal(packagePriceForNights(38500, 7, 7, '2027-01-01'), 38500)
  assert.equal(packagePriceForNights(100, 3, 1, '2026-12-06'), 33.33)
  assert.equal(packagePriceForNights(0, 4, 4, '2026-12-06'), 0)
  for (const date of ['2026-02-30', 'not-a-date', '2026-13-06']) assert.throws(() => packagePriceForNights(16940, 4, 4, date), RangeError)
})

test('all enquiry types save with unique references and preserve custom itinerary text and price inclusions', async () => {
  const DB = database()
  try {
    for (const kind of ['hotel', 'car', 'package', 'contact']) {
      const body = payload(kind)
      if (kind === 'hotel' || kind === 'package') body.fields.priceInclusions = 'All taxes and charges included'
      if (kind === 'package') body.fields.packageRate = '₹8,470 per person for 2 nights; based on ₹16,940 for 4 nights'
      if (kind === 'package' || kind === 'car') body.fields.arrivalBetween6PmAnd7Am = kind === 'package' ? 'Yes' : 'No'
      body.fields.customDetails = 'Day 1: Srinagar\nDay 2: Gulmarg; vegetarian meals'
      const response = await send(DB, body)
      assert.equal(response.status, 201)
      const saved = await response.json()
      assert.equal(saved.saved, true)
      assert.equal(saved.requestReference, body.reference)
      assert.match(saved.reference, /^AVELOF_(HTL|CAB|CSTM|INQ)_1000[1-4]$/)
      const row = DB.sqlite.prepare('SELECT * FROM enquiries WHERE reference = ?').get(body.reference)
      assert.equal(row.public_reference, saved.reference)
      assert.equal(row.details, body.fields.customDetails)
      assert.deepEqual(JSON.parse(row.fields_json), body.fields)
      assert.equal(row.status, 'new')
    }
  } finally { DB.sqlite.close() }
})

test('planned trip enquiries preserve a total traveller count and the completed plan', async () => {
  const DB = database()
  try {
    const body = payload()
    delete body.fields.adults
    delete body.fields.children
    Object.assign(body.fields, { numberOfPeople: '5', carRental: 'Toyota Innova Crysta', placesToVisit: 'Day 1: Srinagar; hotel: selected stay', customDetails: 'Complete selected itinerary and rates' })
    assert.equal((await send(DB, body)).status, 201)
    const row = DB.sqlite.prepare('SELECT * FROM enquiries WHERE reference = ?').get(body.reference)
    assert.deepEqual(JSON.parse(row.fields_json), body.fields)
    assert.equal(row.adults, 5)
    assert.equal(row.details, body.fields.customDetails)
    assert.equal((await send(DB, body)).status, 200)
    for (const invalid of ['0', '101', '1.5', '']) {
      assert.equal((await send(DB, { ...body, reference: payload().reference, fields: { ...body.fields, numberOfPeople: invalid } })).status, 400)
    }
    assert.equal((await send(DB, { ...body, reference: payload().reference, fields: { ...body.fields, adults: '2', children: '0' } })).status, 400)
    assert.equal((await send(DB, { ...body, reference: payload().reference, fields: { ...body.fields, numberOfPeople: undefined } })).status, 400)
    assert.equal((await send(DB, { ...body, reference: payload().reference, fields: { ...body.fields, placesToVisit: undefined } })).status, 400)
  } finally { DB.sqlite.close() }
})

test('hotel enquiries preserve room quantities and reject insufficient capacity including children', async () => {
  const DB = database()
  try {
    const body = payload('hotel')
    Object.assign(body.fields, { adults: '6', children: '2', roomType: 'Standard', roomCount: '4', hotelNightlyTotal: 'INR 12,000 for 4 rooms per night', hotelStayEstimate: 'INR 24,000 for 2 nights', hotelPriceBreakdown: 'Room before GST: INR 2,320; meals before GST: INR 200; GST (5%): INR 126; total including GST: INR 2,646 per room per night', mealCoverage: 'Selected meals cover 2 people per room per day; 4 rooms cover 8 people.' })
    assert.equal((await send(DB, body)).status, 201)
    assert.deepEqual(JSON.parse(DB.sqlite.prepare('SELECT fields_json FROM enquiries WHERE reference = ?').get(body.reference).fields_json), body.fields)
    for (const roomCount of ['0', '3', '4.5', '101', '']) {
      assert.equal((await send(DB, { ...body, reference: payload().reference, fields: { ...body.fields, roomCount } })).status, 400)
    }
    const family = { ...body, reference: payload().reference, fields: { ...body.fields, roomType: 'Family', roomCount: '2' } }
    assert.equal((await send(DB, family)).status, 201)
    assert.equal((await send(DB, { ...family, reference: payload().reference, fields: { ...family.fields, roomCount: '1' } })).status, 400)
    const unspecified = { ...body, reference: payload().reference, fields: { ...body.fields, roomType: undefined, roomCount: '1' } }
    assert.equal((await send(DB, unspecified)).status, 201)
    const savedUnspecified = JSON.parse(DB.sqlite.prepare('SELECT fields_json FROM enquiries WHERE reference = ?').get(unspecified.reference).fields_json)
    assert.equal(savedUnspecified.roomType, undefined)
    assert.equal(savedUnspecified.roomCount, '1')
    assert.equal((await send(DB, { ...body, reference: payload().reference, fields: { ...body.fields, adults: '100', children: '1', roomCount: '100' } })).status, 400)
    const planned = payload()
    Object.assign(planned.fields, { adults: '6', children: '2', placesToVisit: 'Day 1: selected hotel; rooms: 4; all rooms per night: INR 12,000', selectedDestinations: 'Srinagar', selectedActivities: 'Srinagar: Dal Lake shikara ride (Weather permitting)', unionCabRequests: 'Add union cabs in Pahalgam for Aru Valley, Betaab Valley and Chandanwari.', carRental: 'Tempo Traveller 12-seater' })
    assert.equal((await send(DB, planned)).status, 201)
    const row = DB.sqlite.prepare('SELECT * FROM enquiries WHERE reference = ?').get(planned.reference)
    assert.equal(row.adults, 6)
    assert.equal(row.children, 2)
    assert.equal(JSON.parse(row.fields_json).placesToVisit, planned.fields.placesToVisit)
    assert.equal(JSON.parse(row.fields_json).selectedActivities, planned.fields.selectedActivities)
    assert.equal(JSON.parse(row.fields_json).unionCabRequests, planned.fields.unionCabRequests)
    assert.equal((await send(DB, { ...planned, reference: payload().reference, fields: { ...planned.fields, unionCabRequests: 'a'.repeat(2001) } })).status, 400)
    assert.equal((await send(DB, { ...planned, reference: payload().reference, fields: { ...planned.fields, selectedActivities: 'a'.repeat(6001) } })).status, 400)
  } finally { DB.sqlite.close() }
})

test('retry is idempotent; reusing a reference with changed data is rejected', async () => {
  const DB = database()
  try {
    const body = payload()
    const first = await send(DB, body)
    assert.equal(first.status, 201)
    const receipt = await first.json()
    const retry = await send(DB, body)
    assert.equal(retry.status, 200)
    assert.deepEqual(await retry.json(), receipt)
    assert.equal(DB.sqlite.prepare('SELECT count(*) AS total FROM enquiries').get().total, 1)
    body.fields.fullName = 'Different Guest'
    assert.equal((await send(DB, body)).status, 409)
  } finally { DB.sqlite.close() }
})

test('invalid inputs never insert an enquiry', async () => {
  const DB = database()
  try {
    const changes = [
      { adults: '0' }, { children: '101' }, { fullName: '' }, { phoneNumber: '-------' },
      { phoneNumber: '987654321' }, { phoneNumber: '+449876543210' },
      { departureDate: '2027-01-09' }, { arrivalDate: '2027-02-30' },
      { customDetails: 'x'.repeat(20001) }, { unexpectedField: 'not allowed' },
    ]
    for (const change of changes) {
      const body = payload()
      Object.assign(body.fields, change)
      assert.equal((await send(DB, body)).status, 400)
    }
    assert.equal((await send(DB, { ...payload(), website: 'spam' })).status, 400)
    assert.equal((await send(DB, '{')).status, 400)
    assert.equal(DB.sqlite.prepare('SELECT count(*) AS total FROM enquiries').get().total, 0)
  } finally { DB.sqlite.close() }
})

test('endpoint enforces origin, content type, size, method, and missing storage', async () => {
  assert.equal((await send(undefined, payload(), { headers: { Origin: 'https://other.test' } })).status, 403)
  assert.equal((await send(undefined, payload(), { headers: { 'Content-Type': 'text/plain' } })).status, 415)
  assert.equal((await send(undefined, 'x'.repeat(65537))).status, 413)
  assert.equal((await send(undefined, payload())).status, 503)
  const response = await onRequest({ request: new Request('https://avelof.test/api/enquiries'), env: {} })
  assert.equal(response.status, 405)
  assert.equal(response.headers.get('Cache-Control'), 'no-store')
})

test('rate limiting blocks the sixth new enquiry, but allows a safe retry', async () => {
  const DB = database()
  try {
    const first = payload()
    assert.equal((await send(DB, first)).status, 201)
    for (let attempt = 1; attempt < 5; attempt++) assert.equal((await send(DB, payload())).status, 201)
    const blocked = await send(DB, payload())
    assert.equal(blocked.status, 429)
    assert.equal(blocked.headers.get('Retry-After'), '600')
    assert.equal((await send(DB, first)).status, 200)
    assert.equal(DB.sqlite.prepare('SELECT count(*) AS total FROM enquiries').get().total, 5)
  } finally { DB.sqlite.close() }
})

test('storage failures never return a saved confirmation', async () => {
  const DB = { prepare() { throw new Error('Database offline') } }
  const response = await send(DB, payload())
  assert.equal(response.status, 503)
  assert.equal((await response.json()).saved, undefined)
})

test('Comfort, Classic, Premium and legacy Deluxe references share a sequence without consuming numbers on retry', async () => {
  const DB = database()
  try {
    const comfort = payload()
    comfort.fields.packagePreference = 'Comfort'
    assert.equal((await (await send(DB, comfort)).json()).reference, 'AVELOF_DLX_10001')
    assert.equal((await (await send(DB, comfort)).json()).reference, 'AVELOF_DLX_10001')
    const legacyDeluxe = payload()
    legacyDeluxe.fields.packagePreference = 'Deluxe'
    assert.equal((await (await send(DB, legacyDeluxe)).json()).reference, 'AVELOF_DLX_10002')
    const classic = payload()
    classic.fields.packagePreference = 'Classic'
    assert.equal((await (await send(DB, classic)).json()).reference, 'AVELOF_CLS_10003')
    const premium = payload()
    premium.fields.packagePreference = 'Premium'
    assert.equal((await (await send(DB, premium)).json()).reference, 'AVELOF_PRM_10004')
    assert.equal((await (await send(DB, payload())).json()).reference, 'AVELOF_CSTM_10005')
  } finally { DB.sqlite.close() }
})

test('short reference migration preserves existing enquiries and assigns their IDs in order', () => {
  const sqlite = new DatabaseSync(':memory:')
  try {
    sqlite.exec(readFileSync(new URL('../../migrations/0001_enquiries.sql', import.meta.url), 'utf8'))
    const body = payload()
    body.fields.packagePreference = 'Deluxe'
    sqlite.prepare('INSERT INTO enquiries (reference, kind, full_name, phone_number, adults, children, details, fields_json, payload_hash) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(body.reference, body.kind, body.fields.fullName, body.fields.phoneNumber, 2, 0, 'Existing customer details', JSON.stringify(body.fields), 'existing-hash')
    sqlite.exec(readFileSync(new URL('../../migrations/0002_short_enquiry_references.sql', import.meta.url), 'utf8'))
    const row = sqlite.prepare('SELECT * FROM enquiries').get()
    assert.equal(row.reference, body.reference)
    assert.equal(row.public_reference, 'AVELOF_DLX_10001')
    assert.equal(row.details, 'Existing customer details')
    assert.deepEqual(JSON.parse(row.fields_json), body.fields)
  } finally { sqlite.close() }
})

test('reference allocation failures can be retried without losing the saved enquiry', async () => {
  const DB = database()
  try {
    const body = payload()
    const prepare = DB.prepare
    DB.prepare = (sql) => {
      if (sql.includes('INSERT INTO enquiry_reference_numbers')) throw new Error('Temporary allocation failure')
      return prepare(sql)
    }
    assert.equal((await send(DB, body)).status, 503)
    assert.equal((await send(DB, body)).status, 503)
    DB.prepare = prepare
    const retry = await send(DB, body)
    assert.equal(retry.status, 200)
    assert.equal((await retry.json()).reference, 'AVELOF_CSTM_10001')
    assert.equal(DB.sqlite.prepare('SELECT count(*) AS total FROM enquiries').get().total, 1)
  } finally { DB.sqlite.close() }
})

test('deleting an enquiry removes its numbering link without reusing its number', async () => {
  const DB = database()
  try {
    const body = payload()
    assert.equal((await (await send(DB, body)).json()).reference, 'AVELOF_CSTM_10001')
    DB.sqlite.prepare('DELETE FROM enquiries WHERE reference = ?').run(body.reference)
    assert.equal(DB.sqlite.prepare('SELECT count(*) AS total FROM enquiry_reference_numbers').get().total, 0)
    assert.equal((await (await send(DB, payload())).json()).reference, 'AVELOF_CSTM_10002')
  } finally { DB.sqlite.close() }
})

test('private customer codes are stable per enquiry but cannot be used for other enquiries', async () => {
  const secret = 'test-secret-with-more-than-thirty-two-characters'
  const first = await customerAccessCode(secret, 'first')
  assert.match(first, /^[a-f0-9]{64}$/)
  assert.equal(first, await customerAccessCode(secret, 'first'))
  assert.notEqual(first, await customerAccessCode(secret, 'second'))
  assert.notEqual(first, await customerAccessCode('another-secret', 'first'))
})

test('admin cookies require valid signatures, expire, and stop working after secret rotation', async () => {
  const env = { ENQUIRY_ACCESS_SECRET: 'test-secret-with-more-than-thirty-two-characters', ENQUIRY_ADMIN_CODE_HASH: await hashText('123456789012345678901234567890123456789012345678') }
  const token = await createAdminSession(env)
  const request = new Request('https://avelof.test', { headers: { Cookie: `__Host-avelof_admin=${token}` } })
  assert.equal(await isAdmin(request, env), true)
  assert.equal(await isAdmin(new Request('https://avelof.test'), env), false)
  assert.equal(await isAdmin(new Request('https://avelof.test', { headers: { Cookie: `__Host-avelof_admin=${token}tampered` } }), env), false)
  assert.equal(await isAdmin(request, { ...env, ENQUIRY_ADMIN_CODE_HASH: '0'.repeat(64) }), false)
  const expired = token.replace(token.split('.')[1], '1')
  assert.equal(await isAdmin(new Request('https://avelof.test', { headers: { Cookie: `__Host-avelof_admin=${expired}` } }), env), false)
  const cookie = adminCookie(request, token)
  assert.match(cookie, /HttpOnly; SameSite=Strict; Path=\/; Max-Age=1800; Secure/)
  assert.doesNotMatch(cookie, /Domain=/)
})

async function access(DB, body, options = {}) {
  const input = body && typeof body === 'object' && body.action === 'admin-login' ? { username: business.phone, ...body } : body
  const request = new Request(`https://avelof.test/api/enquiry-access${options.query ?? ''}`, {
    method: body ? 'POST' : 'GET',
    headers: { Origin: 'https://avelof.test', 'Content-Type': 'application/json', ...options.headers },
    ...(input ? { body: typeof input === 'string' ? input : JSON.stringify(input) } : {}),
  })
  return onAccessRequest({ request, env: { DB, ENQUIRY_ACCESS_SECRET: 'test-secret-with-more-than-thirty-two-characters', ENQUIRY_ADMIN_CODE_HASH: await hashText('123456789012345678901234567890123456789012345678'), ...options.env } })
}

async function pushRequest(DB, method, body, options = {}) {
  const request = new Request('https://avelof.test/api/push', {
    method,
    headers: { Origin: 'https://avelof.test', ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...options.headers },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  return onPushRequest({ request, env: {
    DB,
    ENQUIRY_ACCESS_SECRET: 'test-secret-with-more-than-thirty-two-characters',
    ENQUIRY_ADMIN_CODE_HASH: await hashText('123456789012345678901234567890123456789012345678'),
    ENQUIRY_VAPID_PUBLIC_KEY: 'test-public-key',
    ENQUIRY_VAPID_PRIVATE_KEY: 'test-private-key',
    ENQUIRY_VAPID_SUBJECT: 'mailto:info@avelof.in',
    ...options.env,
  } })
}

test('customers need the correct private code and receive only their own enquiry', async () => {
  const DB = database()
  try {
    const first = await (await send(DB, payload())).json()
    const second = await (await send(DB, payload())).json()
    assert.match(first.accessCode, /^[a-f0-9]{64}$/)
    assert.equal(DB.sqlite.prepare('SELECT access_code_hash FROM enquiries WHERE public_reference = ?').get(first.reference).access_code_hash, await hashText(first.accessCode))
    const success = await access(DB, { action: 'lookup', reference: first.reference, accessCode: first.accessCode })
    assert.equal(success.status, 200)
    const body = await success.json()
    assert.equal(body.enquiry.reference, first.reference)
    assert.equal(body.enquiry.fields.fullName, 'T*s* G***t')
    assert.equal(body.enquiry.fields.phoneNumber, '9*******10')
    assert.equal(body.enquiry.access_code_hash, undefined)
    assert.equal(body.enquiry.payload_hash, undefined)
    assert.equal(body.enquiry.requestReference, undefined)
    assert.equal((await access(DB, { action: 'lookup', reference: second.reference, accessCode: first.accessCode })).status, 404)
    assert.equal((await access(DB, { action: 'lookup', reference: first.reference, accessCode: '0'.repeat(64) })).status, 404)
    assert.equal((await access(DB, { action: 'lookup', reference: first.reference })).status, 400)
    assert.match(success.headers.get('Cache-Control'), /no-store/)
  } finally { DB.sqlite.close() }
})

test('admin list requires a signed cookie; login, filters, logout and no secret leakage work', async () => {
  const DB = database()
  try {
    const saved = await (await send(DB, payload())).json()
    assert.equal((await access(DB)).status, 401)
    assert.equal((await access(DB, { action: 'admin-login', code: '0'.repeat(48) })).status, 401)
    const login = await access(DB, { action: 'admin-login', code: '123456789012345678901234567890123456789012345678' })
    assert.equal(login.status, 200)
    const Cookie = login.headers.get('Set-Cookie').split(';')[0]
    assert.match(login.headers.get('Set-Cookie'), /HttpOnly; SameSite=Strict; Path=\/; Max-Age=1800; Secure/)
    const listing = await access(DB, undefined, { headers: { Cookie } })
    assert.equal(listing.status, 200)
    const body = await listing.json()
    assert.equal(body.total, 1)
    assert.equal(body.enquiries[0].reference, saved.reference)
    assert.equal(body.enquiries[0].accessCode, undefined)
    const filtered = await access(DB, undefined, { headers: { Cookie }, query: '?status=completed' })
    assert.equal((await filtered.json()).total, 0)
    assert.equal((await access(DB, undefined, { headers: { Cookie }, query: '?page=-1' })).status, 400)
    const logout = await access(DB, { action: 'logout' }, { headers: { Cookie } })
    assert.match(logout.headers.get('Set-Cookie'), /Max-Age=0/)
    assert.equal((await access(DB, undefined, { headers: { Cookie: `${Cookie}x` } })).status, 401)
  } finally { DB.sqlite.close() }
})

test('access API blocks cross-origin requests, oversized input and brute-force attempts', async () => {
  const DB = database()
  try {
    const login = { action: 'admin-login', code: '0'.repeat(48) }
    assert.equal((await access(DB, login, { headers: { Origin: 'https://evil.test' } })).status, 403)
    assert.equal((await access(DB, 'x'.repeat(8193))).status, 413)
    for (let attempt = 0; attempt < 10; attempt++) assert.equal((await access(DB, login)).status, 401)
    assert.equal((await access(DB, login)).status, 429)
  } finally { DB.sqlite.close() }
})

test('legacy enquiries remain private and visible only to an authenticated admin', async () => {
  const DB = database()
  try {
    const body = payload()
    const response = await send(DB, body)
    const saved = await response.json()
    DB.sqlite.prepare('UPDATE enquiries SET access_code_hash = NULL WHERE reference = ?').run(body.reference)
    assert.equal((await access(DB, { action: 'lookup', reference: saved.reference, accessCode: saved.accessCode })).status, 404)
  } finally { DB.sqlite.close() }
})

test('ID-only summary exposes only selected booking details and masked contacts, never free text', async () => {
  const DB = database()
  try {
    const input = payload()
    Object.assign(input.fields, { fullName: 'Robert Smith', customDetails: 'Robert Smith, private address and passport', placesToVisit: 'Private itinerary', selectedDestinations: 'Private place', selectedActivities: 'Private activity requests', unionCabRequests: 'Private union cab requests' })
    const saved = await (await send(DB, input)).json()
    const response = await access(DB, { action: 'booking-summary', reference: saved.reference })
    assert.equal(response.status, 200)
    const body = await response.json()
    assert.deepEqual(body.booking, { reference: saved.reference, kind: 'package', status: 'received', maskedName: 'R***r* S***h', maskedPhone: '9*******10', bookingDetails: { type: 'Customized package', name: 'Customized package', startLabel: 'Start date', endLabel: 'End date', startDate: '2027-01-10', endDate: '2027-01-12' } })
    const output = JSON.stringify(body)
    for (const hidden of ['Robert Smith', '+91 9876543210', 'private address', 'Private itinerary', 'Private place', 'Private activity requests', 'Private union cab requests', saved.accessCode, input.reference]) assert.equal(output.includes(hidden), false)
    assert.equal((await access(DB, { action: 'booking-summary', reference: 'AVELOF_DLX_99999' })).status, 404)
    assert.equal((await access(DB, { action: 'booking-summary', reference: saved.reference }, { headers: { Origin: 'https://other.test' } })).status, 403)
    assert.match(response.headers.get('Cache-Control'), /no-store/)
  } finally { DB.sqlite.close() }
})

test('admin status changes persist and are visible to customers; unsigned and stale writes fail', async () => {
  const DB = database()
  try {
    const saved = await (await send(DB, payload())).json()
    const change = { action: 'admin-status', reference: saved.reference, status: 'booked', version: 0 }
    assert.equal((await access(DB, change)).status, 401)
    const login = await access(DB, { action: 'admin-login', code: '123456789012345678901234567890123456789012345678' })
    const Cookie = login.headers.get('Set-Cookie').split(';')[0]
    for (const [version, status] of ['booked', 'running', 'completed'].entries()) {
      const updated = await access(DB, { ...change, version, status }, { headers: { Cookie } })
      assert.equal(updated.status, 200)
      const body = await updated.json()
      assert.equal(body.enquiry.status, status)
      assert.equal(body.enquiry.statusVersion, version + 1)
      assert.ok(body.enquiry.statusUpdatedAt)
      assert.equal(body.enquiry.fields.fullName, 'Test Guest')
      const customer = await (await access(DB, { action: 'booking-summary', reference: saved.reference })).json()
      assert.equal(customer.booking.status, status)
    }
    assert.equal((await access(DB, change, { headers: { Cookie } })).status, 409)
    assert.equal((await access(DB, { ...change, version: 3, status: 'unknown' }, { headers: { Cookie } })).status, 400)
    const filtered = await access(DB, undefined, { headers: { Cookie }, query: '?status=completed' })
    assert.equal((await filtered.json()).total, 1)
    assert.equal(DB.sqlite.prepare('SELECT status, booking_status FROM enquiries').get().status, 'new')
    assert.equal(DB.sqlite.prepare('SELECT booking_status FROM enquiries').get().booking_status, 'completed')
  } finally { DB.sqlite.close() }
})

test('only the current admin session can permanently delete an enquiry and its reference allocation', async () => {
  const DB = database()
  try {
    const saved = await (await send(DB, payload())).json()
    const deletion = { action: 'admin-delete', reference: saved.reference, version: 0 }
    assert.equal(DB.sqlite.prepare('SELECT count(*) AS total FROM enquiry_reference_numbers').get().total, 1)
    assert.equal((await access(DB, deletion)).status, 401)
    const login = await access(DB, { action: 'admin-login', code: '123456789012345678901234567890123456789012345678' })
    const Cookie = login.headers.get('Set-Cookie').split(';')[0]
    assert.equal((await access(DB, deletion, { headers: { Cookie, Origin: 'https://other.test' } })).status, 403)
    assert.equal((await access(DB, { ...deletion, version: 1 }, { headers: { Cookie } })).status, 409)
    assert.equal(DB.sqlite.prepare('SELECT count(*) AS total FROM enquiries').get().total, 1)
    const response = await access(DB, deletion, { headers: { Cookie } })
    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), { deleted: true, reference: saved.reference })
    assert.equal(DB.sqlite.prepare('SELECT count(*) AS total FROM enquiries').get().total, 0)
    assert.equal(DB.sqlite.prepare('SELECT count(*) AS total FROM enquiry_reference_numbers').get().total, 0)
    assert.equal((await access(DB, { action: 'booking-summary', reference: saved.reference })).status, 404)
    assert.equal((await access(DB, deletion, { headers: { Cookie } })).status, 409)
  } finally { DB.sqlite.close() }
})

test('authenticator uses RFC 6238 six-digit vectors and a bounded thirty-second window', async () => {
  const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'
  assert.equal(validTotpSecret(secret), true)
  assert.equal(validTotpSecret(secret.toLowerCase()), false)
  assert.equal(validTotpSecret(''), false)
  for (const [seconds, expected] of [[59, '287082'], [1111111109, '081804'], [1111111111, '050471'], [1234567890, '005924'], [2000000000, '279037'], [20000000000, '353130']]) {
    assert.equal(await totpCode(secret, Math.floor(seconds / 30)), expected)
    assert.equal(await matchingTotpCounter(secret, expected, seconds * 1000), Math.floor(seconds / 30))
  }
  const counter = 1000
  const code = await totpCode(secret, counter)
  assert.equal(await matchingTotpCounter(secret, code, (counter - 1) * 30000), counter)
  assert.equal(await matchingTotpCounter(secret, code, (counter + 1) * 30000), counter)
  assert.equal(await matchingTotpCounter(secret, code, (counter + 2) * 30000), null)
  assert.equal(await matchingTotpCounter(secret, '12345', counter * 30000), null)
  assert.equal(await matchingTotpCounter(secret, 'ABCDEF', counter * 30000), null)
})

test('authenticator is mandatory after enrollment, codes cannot be replayed and old sessions are invalidated', async () => {
  const DB = database()
  const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'
  const env = { ENQUIRY_ADMIN_TOTP_SECRET: secret }
  const credentials = { action: 'admin-login', code: '123456789012345678901234567890123456789012345678' }
  try {
    const oldLogin = await access(DB, credentials)
    const oldCookie = oldLogin.headers.get('Set-Cookie').split(';')[0]
    assert.equal((await access(DB, undefined, { env, headers: { Cookie: oldCookie } })).status, 401)
    const first = await access(DB, credentials, { env })
    assert.equal(first.status, 200)
    assert.deepEqual(await first.json(), { requiresAuthenticator: true })
    assert.equal(first.headers.get('Set-Cookie'), null)
    const incorrectPassword = await access(DB, { ...credentials, code: 'bad-password' }, { env })
    assert.equal(incorrectPassword.status, 401)
    assert.equal(incorrectPassword.headers.get('Set-Cookie'), null)
    const wrongCode = await access(DB, { ...credentials, authenticatorCode: 'abcdef' }, { env })
    assert.equal(wrongCode.status, 400)
    const expiredCode = await totpCode(secret, Math.floor(Date.now() / 30000) - 10)
    assert.equal((await access(DB, { ...credentials, authenticatorCode: expiredCode }, { env })).status, 401)
    const code = await totpCode(secret, Math.floor(Date.now() / 30000))
    const input = { ...credentials, authenticatorCode: code }
    const responses = await Promise.all([access(DB, input, { env }), access(DB, input, { env })])
    assert.deepEqual(responses.map((response) => response.status).sort(), [200, 401])
    const success = responses.find((response) => response.status === 200)
    assert.deepEqual(await success.json(), { signedIn: true })
    const Cookie = success.headers.get('Set-Cookie').split(';')[0]
    assert.equal((await access(DB, undefined, { env, headers: { Cookie } })).status, 200)
    assert.equal((await access(DB, undefined, { headers: { Cookie } })).status, 401)
    assert.equal((await access(DB, undefined, { env: { ENQUIRY_ADMIN_TOTP_SECRET: 'A'.repeat(32) }, headers: { Cookie } })).status, 401)
    assert.equal((await access(DB, input, { env })).status, 401)
    assert.equal((await access(DB, credentials, { env: { ENQUIRY_ADMIN_TOTP_SECRET: '' } })).status, 503)
    assert.equal((await access(DB, undefined, { env: { ENQUIRY_ADMIN_TOTP_SECRET: '' }, headers: { Cookie: oldCookie } })).status, 401)
    assert.equal(JSON.stringify(DB.sqlite.prepare('SELECT * FROM admin_totp_counters').all()).includes(secret), false)
  } finally { DB.sqlite.close() }
})

test('authenticator login is rate limited and fails closed if replay storage is unavailable', async () => {
  const DB = database()
  const env = { ENQUIRY_ADMIN_TOTP_SECRET: 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ' }
  const credentials = { action: 'admin-login', code: '123456789012345678901234567890123456789012345678' }
  try {
    DB.sqlite.exec('DROP TABLE admin_totp_counters')
    const code = await totpCode(env.ENQUIRY_ADMIN_TOTP_SECRET, Math.floor(Date.now() / 30000))
    const failed = await access(DB, { ...credentials, authenticatorCode: code }, { env })
    assert.equal(failed.status, 503)
    assert.equal(failed.headers.get('Set-Cookie'), null)
    for (let index = 0; index < 9; index++) assert.equal((await access(DB, { ...credentials, code: 'bad-password' }, { env })).status, 401)
    const limited = await access(DB, credentials, { env })
    assert.equal(limited.status, 429)
    assert.equal(limited.headers.get('Retry-After'), '600')
  } finally { DB.sqlite.close() }
})

test('push subscriptions are private to the owner and can be enabled or removed per device', async () => {
  const DB = database()
  try {
    assert.equal((await pushRequest(DB, 'GET')).status, 401)
    const login = await access(DB, { action: 'admin-login', code: '123456789012345678901234567890123456789012345678' })
    const Cookie = login.headers.get('Set-Cookie').split(';')[0]
    const endpoint = 'https://push.example.test/device/one'
    const subscription = { endpoint, expirationTime: null, keys: { p256dh: 'p'.repeat(65), auth: 'a'.repeat(22) } }
    const initial = await pushRequest(DB, 'GET', undefined, { headers: { Cookie } })
    assert.deepEqual(await initial.json(), { available: true, publicKey: 'test-public-key', subscriptionCount: 0 })
    assert.equal((await pushRequest(DB, 'POST', { action: 'subscribe', subscription })).status, 401)
    assert.equal((await pushRequest(DB, 'POST', { action: 'subscribe', subscription }, { headers: { Cookie, Origin: 'https://evil.test' } })).status, 403)
    assert.deepEqual(await (await pushRequest(DB, 'POST', { action: 'subscribe', subscription }, { headers: { Cookie } })).json(), { enabled: true, subscriptionCount: 1 })
    assert.deepEqual(await (await pushRequest(DB, 'POST', { action: 'subscribe', subscription: { ...subscription, keys: { ...subscription.keys, p256dh: 'q'.repeat(65) } } }, { headers: { Cookie } })).json(), { enabled: true, subscriptionCount: 1 })
    assert.equal(DB.sqlite.prepare('SELECT p256dh FROM push_subscriptions WHERE endpoint = ?').get(endpoint).p256dh, 'q'.repeat(65))
    assert.deepEqual(await (await pushRequest(DB, 'DELETE', { action: 'unsubscribe', endpoint }, { headers: { Cookie } })).json(), { enabled: false, subscriptionCount: 0 })
    assert.equal(DB.sqlite.prepare('SELECT count(*) AS total FROM push_subscriptions').get().total, 0)
  } finally { DB.sqlite.close() }
})

test('device test notifications require admin access and a saved subscription, reporting delivery failures', async () => {
  const DB = database()
  const originalFetch = globalThis.fetch
  const vapidKey = createECDH('prime256v1')
  const deviceKey = createECDH('prime256v1')
  vapidKey.generateKeys()
  deviceKey.generateKeys()
  const env = {
    ENQUIRY_VAPID_PUBLIC_KEY: vapidKey.getPublicKey(undefined, 'uncompressed').toString('base64url'),
    ENQUIRY_VAPID_PRIVATE_KEY: vapidKey.getPrivateKey().toString('base64url'),
  }
  const endpoint = 'https://push.example.test/device/test'
  const otherEndpoint = 'https://push.example.test/device/other'
  const subscription = {
    endpoint, keys: {
      p256dh: deviceKey.getPublicKey(undefined, 'uncompressed').toString('base64url'),
      auth: randomBytes(16).toString('base64url'),
    },
  }
  let deliveries = 0
  let deliveryStatus = 201
  globalThis.fetch = async (input, init) => {
    deliveries++
    assert.equal(String(input), endpoint)
    assert.match(new Headers(init.headers).get('authorization'), /^vapid t=/)
    assert.equal(new Headers(init.headers).get('content-encoding'), 'aes128gcm')
    assert.ok(init.body.byteLength > 0)
    return new Response(null, { status: deliveryStatus })
  }
  try {
    const login = await access(DB, { action: 'admin-login', code: '123456789012345678901234567890123456789012345678' })
    const Cookie = login.headers.get('Set-Cookie').split(';')[0]
    const options = { headers: { Cookie }, env }
    const action = { action: 'test', endpoint }
    assert.equal((await pushRequest(DB, 'POST', action)).status, 401)
    assert.equal((await pushRequest(DB, 'POST', action, { ...options, headers: { Cookie, Origin: 'https://evil.test' } })).status, 403)
    assert.equal((await pushRequest(DB, 'DELETE', action, options)).status, 405)
    assert.equal((await pushRequest(DB, 'POST', action, options)).status, 409)
    assert.equal(deliveries, 0)
    await pushRequest(DB, 'POST', { action: 'subscribe', subscription }, options)
    await pushRequest(DB, 'POST', { action: 'subscribe', subscription: { ...subscription, endpoint: otherEndpoint } }, options)
    const success = await pushRequest(DB, 'POST', action, options)
    assert.equal(success.status, 200)
    assert.deepEqual(await success.json(), { sent: true })
    assert.equal(deliveries, 1)
    deliveryStatus = 403
    assert.equal((await pushRequest(DB, 'POST', action, options)).status, 503)
    assert.equal(DB.sqlite.prepare('SELECT count(*) AS total FROM push_subscriptions').get().total, 2)
    deliveryStatus = 410
    assert.equal((await pushRequest(DB, 'POST', action, options)).status, 409)
    assert.equal(DB.sqlite.prepare('SELECT count(*) AS total FROM push_subscriptions').get().total, 1)
    assert.ok(DB.sqlite.prepare('SELECT endpoint FROM push_subscriptions WHERE endpoint = ?').get(otherEndpoint))
    assert.equal(deliveries, 3)
    assert.equal((await pushRequest(DB, 'POST', action, options)).status, 409)
    assert.equal(deliveries, 3)
  } finally { globalThis.fetch = originalFetch; DB.sqlite.close() }
})

test('new bookings, reviews and hotels queue one owner push only after a new insert', async () => {
  const DB = database()
  const vapid = { ENQUIRY_VAPID_PUBLIC_KEY: 'test-public-key', ENQUIRY_VAPID_PRIVATE_KEY: 'test-private-key', ENQUIRY_VAPID_SUBJECT: 'mailto:info@avelof.in' }
  const tasks = []
  const waitUntil = (task) => tasks.push(task)
  try {
    const booking = payload()
    assert.equal((await send(DB, booking, { env: vapid, waitUntil })).status, 201)
    assert.equal(tasks.length, 1)
    await Promise.all(tasks.splice(0))
    assert.equal((await send(DB, booking, { env: vapid, waitUntil })).status, 200)
    assert.equal(tasks.length, 0)

    const review = reviewPayload()
    assert.equal((await reviewRequest(DB, 'POST', review, { env: vapid, waitUntil })).status, 201)
    assert.equal(tasks.length, 1)
    await Promise.all(tasks.splice(0))
    assert.equal((await reviewRequest(DB, 'POST', review, { env: vapid, waitUntil })).status, 200)
    assert.equal(tasks.length, 0)
    const hotel = hotelPayload()
    const bucket = hotelBucket()
    assert.equal((await hotelRequest(DB, bucket, 'POST', hotel, { env: vapid, waitUntil })).status, 201)
    assert.equal(tasks.length, 1)
    await Promise.all(tasks.splice(0))
    assert.equal((await hotelRequest(DB, bucket, 'POST', hotel, { env: vapid, waitUntil })).status, 200)
    assert.equal(tasks.length, 0)
  } finally { DB.sqlite.close() }
})

test('owner push delivery encrypts the generic alert and removes expired subscriptions', async () => {
    const DB = database()
    const vapidKey = createECDH('prime256v1')
    const subscriptionKey = createECDH('prime256v1')
    vapidKey.generateKeys()
    subscriptionKey.generateKeys()
    const endpoint = 'https://push.example.test/device/expired'
    DB.sqlite.prepare('INSERT INTO push_subscriptions (endpoint, p256dh, auth) VALUES (?, ?, ?)')
      .run(endpoint, subscriptionKey.getPublicKey(undefined, 'uncompressed').toString('base64url'), randomBytes(16).toString('base64url'))
    const env = {
      DB,
      ENQUIRY_VAPID_PUBLIC_KEY: vapidKey.getPublicKey(undefined, 'uncompressed').toString('base64url'),
      ENQUIRY_VAPID_PRIVATE_KEY: vapidKey.getPrivateKey().toString('base64url'),
      ENQUIRY_VAPID_SUBJECT: 'mailto:info@avelof.in',
    }
    const originalFetch = globalThis.fetch
    let pushRequest
    globalThis.fetch = async (input, init) => {
      pushRequest = { endpoint: String(input), headers: new Headers(init.headers), body: init.body }
      return new Response(null, { status: 410 })
    }
    try {
      const tasks = []
      queueOwnerPush(env, (task) => tasks.push(task), { title: 'New booking enquiry', body: '1 new booking · AVELOF_DLX_10001', url: '/admin/panel', tag: 'booking-test' })
      await Promise.all(tasks)
      assert.equal(pushRequest.endpoint, endpoint)
      assert.match(pushRequest.headers.get('authorization'), /^vapid t=/)
      assert.equal(pushRequest.headers.get('content-encoding'), 'aes128gcm')
      assert.ok(pushRequest.body.byteLength > 0)
      assert.equal(DB.sqlite.prepare('SELECT count(*) AS total FROM push_subscriptions').get().total, 0)
    } finally {
      globalThis.fetch = originalFetch
      DB.sqlite.close()
    }
  })

  test('masked status lookup has a separate bounded rate limit', async () => {
  const DB = database()
  try {
    const saved = await (await send(DB, payload())).json()
    for (let attempt = 0; attempt < 60; attempt++) assert.equal((await access(DB, { action: 'booking-summary', reference: saved.reference })).status, 200)
    assert.equal((await access(DB, { action: 'booking-summary', reference: saved.reference })).status, 429)
    assert.equal((await access(DB, { action: 'lookup', reference: saved.reference, accessCode: saved.accessCode })).status, 200)
  } finally { DB.sqlite.close() }
})

test('phone-only search returns related masked summaries, never submitted private details', async () => {
  const DB = database()
  try {
    const saved = []
    for (const kind of ['package', 'hotel', 'car']) {
      const input = payload(kind)
      input.fields.customDetails = 'Private address and travel details'
      saved.push(await (await send(DB, input)).json())
    }
    const response = await access(DB, { action: 'booking-search', identifier: '98765 43210' })
    assert.equal(response.status, 200)
    const data = await response.json()
    assert.equal(data.bookings.length, 3)
    assert.deepEqual(new Set(data.bookings.map((item) => item.reference)), new Set(saved.map((item) => item.reference)))
    for (const identifier of ['9876543210', '919876543210', '+91 9876543210']) {
      const variant = await access(DB, { action: 'booking-search', identifier })
      assert.equal(variant.status, 200)
      assert.deepEqual(new Set((await variant.json()).bookings.map((item) => item.reference)), new Set(saved.map((item) => item.reference)))
    }
    for (const item of data.bookings) assert.deepEqual(Object.keys(item).sort(), ['bookingDetails', 'kind', 'maskedName', 'maskedPhone', 'reference', 'status'])
    const output = JSON.stringify(data)
    for (const privateValue of ['Test Guest', '9876543210', 'Private address', saved[0].accessCode]) assert.equal(output.includes(privateValue), false)
    const exact = await access(DB, { action: 'booking-search', identifier: saved[0].reference.toLowerCase() })
    assert.equal((await exact.json()).bookings.length, 1)
    assert.equal((await access(DB, { action: 'booking-search', identifier: '9999999999' })).status, 404)
    assert.equal((await access(DB, { action: 'booking-search', identifier: "bad' OR 1=1" })).status, 400)
  } finally { DB.sqlite.close() }
})

test('admin username is required and salted password hashes verify without changing legacy code support', async () => {
  const DB = database()
  try {
    const code = '123456789012345678901234567890123456789012345678'
    assert.equal((await access(DB, JSON.stringify({ action: 'admin-login', code }))).status, 400)
    assert.equal((await access(DB, { action: 'admin-login', username: '+91 9000000000', code })).status, 401)
    assert.equal((await access(DB, { action: 'admin-login', username: business.phone, code })).status, 200)
    const password = 'Test-only long passphrase 47!'
    const salt = '0123456789abcdef0123456789abcdef'
    const hash = pbkdf2Sync(password, Buffer.from(salt, 'hex'), 100000, 32, 'sha256').toString('hex')
    const encoded = `pbkdf2_sha256$100000$${salt}$${hash}`
    assert.equal(await verifyAdminPassword(password, encoded), true)
    assert.equal(await verifyAdminPassword('Wrong test-only passphrase', encoded), false)
    const env = { ENQUIRY_ACCESS_SECRET: 'test-secret-with-more-than-thirty-two-characters', ENQUIRY_ADMIN_CODE_HASH: encoded }
    const login = await onAccessRequest({ request: new Request('https://avelof.test/api/enquiry-access', {
      method: 'POST', headers: { Origin: 'https://avelof.test', 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'admin-login', username: business.phone, code: password }),
    }), env: { ...env, DB } })
    assert.equal(login.status, 200)
    assert.match(login.headers.get('Set-Cookie'), /HttpOnly/)
    const token = await createAdminSession(env)
    assert.equal(await isAdmin(new Request('https://avelof.test', { headers: { Cookie: `__Host-avelof_admin=${token}` } }), env), true)
  } finally { DB.sqlite.close() }
})

test('phone lookup migration indexes existing formatted numbers without changing original details', () => {
  const sqlite = new DatabaseSync(':memory:')
  try {
    const migrations = new URL('../../migrations/', import.meta.url)
    for (const migration of readdirSync(migrations).filter((name) => name.endsWith('.sql') && name < '0005').sort()) sqlite.exec(readFileSync(new URL(migration, migrations), 'utf8'))
    const body = payload()
    const originalPhone = '+91 (98765) 43210'
    sqlite.prepare('INSERT INTO enquiries (reference, kind, full_name, phone_number, adults, children, fields_json, payload_hash) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(body.reference, body.kind, body.fields.fullName, originalPhone, 2, 0, JSON.stringify(body.fields), 'test-only-hash')
    sqlite.exec(readFileSync(new URL('0005_phone_lookup.sql', migrations), 'utf8'))
    const row = sqlite.prepare('SELECT phone_number, phone_lookup, fields_json FROM enquiries').get()
    assert.equal(row.phone_lookup, '919876543210')
    assert.equal(row.phone_number, originalPhone)
    assert.deepEqual(JSON.parse(row.fields_json), body.fields)
  } finally { sqlite.close() }
})

test('Indian numbers use ten national digits and accept optional 91 prefixes for lookup and admin usernames', () => {
  for (const value of ['9876543210', '98765 43210', '919876543210', '+919876543210', '+91 98765 43210', '+91 (98765) 43210', '\u200e+91\u00a098765\u202f43210\u200e', '\u2066+91 98765\u201143210\u2069']) {
    assert.equal(indianPhoneNumber(value), '9876543210')
    assert.deepEqual(phoneCandidates(value), ['9876543210', '919876543210'])
  }
  for (const value of ['987654321', '98765432101', '+449876543210', 'phone9876543210', '\u200e+91 98765 4321\u200e', '+91 98765 43210 ext 2']) {
    assert.equal(indianPhoneNumber(value), '')
    assert.deepEqual(phoneCandidates(value), [])
  }
  const username = indianPhoneNumber(business.phone)
  assert.match(username, /^\d{10}$/)
  for (const value of [username, `91${username}`, `+91${username}`]) assert.equal(correctAdminUsername(value), true)
})

test('all four booking types preserve every submitted detail in D1 and the authenticated admin response', async () => {
  const DB = database()
  try {
    const login = await access(DB, { action: 'admin-login', code: '123456789012345678901234567890123456789012345678' })
    assert.equal(login.status, 200)
    const Cookie = login.headers.get('Set-Cookie').split(';')[0]
    const cases = [
      { kind: 'hotel', type: 'Hotel booking', name: 'Hotel Royal Imsar', fields: { preferredStay: 'Hotel Royal Imsar', checkInDate: '2027-01-10', checkOutDate: '2027-01-12', breakfast: 'Included', dinner: 'Not included', nightlyRate: 'INR 3500 per couple', stayDuration: '3 days, 2 nights' } },
      { kind: 'car', type: 'Cab booking', name: 'Toyota Innova', fields: { carRental: 'Toyota Innova', startDate: '2027-01-10', endDate: '2027-01-12', rentalDays: '3' } },
      { kind: 'package', type: 'Package booking', name: 'Premium', fields: { packagePreference: 'Premium', arrivalDate: '2027-01-10', departureDate: '2027-01-12', tripDays: '3', tripNights: '2', travelGroup: 'Family', carRental: 'Toyota Innova' } },
      { kind: 'package', type: 'Customized package', name: 'Customized package', fields: { packagePreference: 'Custom package', arrivalDate: '2027-01-10', departureDate: '2027-01-12', tripDays: '3', tripNights: '2', placesToVisit: 'Day 1: Srinagar\nDay 2: Gulmarg', selectedDestinations: 'Srinagar, Gulmarg', vehicleDailyRate: 'INR 2000', vehicleRentalEstimate: 'INR 6000', planningNote: 'Please confirm seasonal access.' } },
    ]
    for (const entry of cases) {
      const input = payload(entry.kind)
      Object.assign(input.fields, entry.fields, { adults: '3', children: '1', customDetails: 'Airport pickup; vegetarian meals; please call before confirming.' })
      const response = await send(DB, input)
      assert.equal(response.status, 201)
      const receipt = await response.json()
      const row = DB.sqlite.prepare('SELECT fields_json, details FROM enquiries WHERE public_reference = ?').get(receipt.reference)
      assert.deepEqual(JSON.parse(row.fields_json), input.fields)
      assert.equal(row.details, input.fields.customDetails)
      const listing = await access(DB, undefined, { headers: { Cookie } })
      assert.equal(listing.status, 200)
      const saved = (await listing.json()).enquiries.find((enquiry) => enquiry.reference === receipt.reference)
      assert.deepEqual(saved.fields, input.fields)
      const requested = requestedBooking(saved.kind, saved.fields)
      assert.equal(requested.type, entry.type)
      assert.equal(requested.name, entry.name)
      assert.equal(requested.startDate, '2027-01-10')
      assert.equal(requested.endDate, '2027-01-12')
      const publicResponse = await access(DB, { action: 'booking-summary', reference: receipt.reference })
      const customer = await publicResponse.json()
      assert.deepEqual(customer.booking.bookingDetails, entry.kind === 'hotel' ? { ...requested, name: 'Hotel selection pending' } : requested)
      const publicText = JSON.stringify(customer)
      for (const hidden of ['vegetarian meals', 'Airport pickup', 'Please confirm seasonal access.', 'Day 1: Srinagar', input.fields.fullName, input.fields.phoneNumber]) assert.equal(publicText.includes(hidden), false)
    }
    assert.equal((await access(DB)).status, 401)
  } finally { DB.sqlite.close() }
})

test('legacy admin summaries show missing selections and dates explicitly without inventing details', () => {
  const requested = requestedBooking('hotel', {})
  assert.equal(requested.name, 'Hotel selection pending')
  assert.equal(requested.startDate, null)
  assert.equal(requested.endDate, null)
})

test('public selections cannot echo arbitrary contact information or notes through a catalog-name field', async () => {
  const DB = database()
  try {
    const input = payload('hotel')
    input.fields.preferredStay = 'Call Test Guest at 9876543210; private address'
    const saved = await (await send(DB, input)).json()
    const response = await access(DB, { action: 'booking-summary', reference: saved.reference })
    const data = await response.json()
    assert.equal(data.booking.bookingDetails.name, 'Hotel selection pending')
    assert.equal(data.booking.bookingDetails.startDate, input.fields.checkInDate)
    assert.equal(data.booking.bookingDetails.endDate, input.fields.checkOutDate)
    assert.equal(JSON.stringify(data).includes(input.fields.preferredStay), false)
  } finally { DB.sqlite.close() }
})

function reviewPayload() {
  return { id: crypto.randomUUID(), reviewerName: 'Test Guest', bookingId: '', experience: 'General experience', rating: 4, title: 'Thoughtful travel', reviewText: 'A carefully arranged trip with helpful local support.', publicationConsent: true, website: '' }
}

async function reviewRequest(DB, method, body, options = {}) {
  return onReviewRequest({ request: new Request(`https://avelof.test/api/reviews${options.query ?? ''}`, {
    method, headers: { Origin: 'https://avelof.test', 'Content-Type': 'application/json', ...options.headers },
    ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
  }), env: {
    DB,
    ENQUIRY_ACCESS_SECRET: 'test-secret-with-more-than-thirty-two-characters',
    ENQUIRY_ADMIN_CODE_HASH: await hashText('123456789012345678901234567890123456789012345678'),
    ...options.env,
  }, ...(options.waitUntil ? { waitUntil: options.waitUntil } : {}) })
}

test('anyone can publish a consented review without booking confirmation; retries do not duplicate it', async () => {
  const DB = database()
  try {
    const input = reviewPayload()
    const response = await reviewRequest(DB, 'POST', input)
    assert.equal(response.status, 201)
    assert.deepEqual(await response.json(), { saved: true, id: input.id, status: 'published' })
    assert.equal((await reviewRequest(DB, 'POST', input)).status, 200)
    assert.equal(DB.sqlite.prepare('SELECT count(*) AS total FROM reviews').get().total, 1)
    const row = DB.sqlite.prepare('SELECT status, published_at FROM reviews WHERE id = ?').get(input.id)
    assert.equal(row.status, 'published')
    assert.ok(row.published_at)
    assert.equal((await reviewRequest(DB, 'POST', { ...input, rating: 3 })).status, 409)
    const listing = await reviewRequest(DB, 'GET')
    const data = await listing.json()
    assert.equal(data.reviews.length, 1)
    assert.equal(data.reviews[0].reviewText, input.reviewText)
    assert.equal(data.reviews[0].bookingId, '')
    assert.equal(data.total, 1)
    assert.equal(data.averageRating, 4)
    assert.equal((await reviewRequest(DB, 'GET', undefined, { query: '?scope=admin' })).status, 401)
    assert.equal((await reviewRequest(DB, 'PATCH', { id: input.id, status: 'published', version: 0 })).status, 401)
    assert.equal((await reviewRequest(DB, 'DELETE', { id: input.id, version: 0 })).status, 401)
  } finally { DB.sqlite.close() }
})

test('published driver ratings are linked by public driver ID and included in driver summaries', async () => {
  const DB = database(), bucket = hotelBucket()
  try {
    const driver = driverPayload()
    const receipt = await (await driverRequest(DB, bucket, 'POST', driver)).json()
    DB.sqlite.prepare("UPDATE driver_registrations SET status = 'approved' WHERE id = ?").run(driver.id)
    const rating = {
      ...reviewPayload(),
      reviewerName: 'Driver guest',
      bookingId: '',
      experience: 'Driver experience',
      driverId: receipt.driverId,
      rating: 5,
      title: '',
      reviewText: 'A helpful driver.',
    }
    assert.equal((await reviewRequest(DB, 'POST', { ...rating, id: crypto.randomUUID(), reviewerName: '' })).status, 400)
    assert.equal((await reviewRequest(DB, 'POST', { ...rating, id: crypto.randomUUID(), reviewText: ' ' })).status, 400)
    assert.equal((await reviewRequest(DB, 'POST', rating)).status, 201)
    const filtered = await (await reviewRequest(DB, 'GET', undefined, { query: `?driverId=${receipt.driverId}` })).json()
    assert.equal(filtered.total, 1)
    assert.equal(filtered.averageRating, 5)
    assert.equal(filtered.reviews[0].driverId, receipt.driverId)
    assert.equal(filtered.reviews[0].reviewerName, 'Driver guest')
    assert.equal(filtered.reviews[0].bookingId, '')
    assert.equal(filtered.reviews[0].reviewText, 'A helpful driver.')
    const listing = await (await driverRequest(DB, bucket, 'GET')).json()
    assert.equal(listing.drivers[0].driverId, receipt.driverId)
    assert.equal(listing.drivers[0].averageRating, 5)
    assert.equal(listing.drivers[0].reviewCount, 1)
    const unavailable = { ...rating, id: crypto.randomUUID(), driverId: 'AVELOF-DRV-99999' }
    assert.equal((await reviewRequest(DB, 'POST', unavailable)).status, 404)
  } finally { DB.sqlite.close() }
})

test('named hotel reviews need text but no booking ID, publish immediately and allow repeat submissions', async () => {
  const DB = database(), bucket = hotelBucket()
  try {
    const hotel = hotelPayload()
    const receipt = await (await hotelRequest(DB, bucket, 'POST', hotel)).json()
    DB.sqlite.prepare("UPDATE hotel_registrations SET status = 'approved' WHERE id = ?").run(hotel.id)
    const rating = {
      ...reviewPayload(),
      reviewerName: 'Hotel guest',
      bookingId: '',
      experience: 'Hotel stay',
      hotelId: receipt.hotelId,
      rating: 4,
      title: '',
      reviewText: 'A comfortable stay.',
    }
    for (const change of [{ reviewerName: '' }, { reviewerName: ' ' }, { reviewText: '' }, { rating: 0 }]) {
      assert.equal((await reviewRequest(DB, 'POST', { ...rating, ...change, id: crypto.randomUUID() })).status, 400)
    }
    for (let count = 0; count < 5; count++) {
      const input = { ...rating, id: count ? crypto.randomUUID() : rating.id }
      const response = await reviewRequest(DB, 'POST', input)
      assert.equal(response.status, 201)
      assert.deepEqual(await response.json(), { saved: true, id: input.id, status: 'published' })
      assert.equal((await reviewRequest(DB, 'POST', input)).status, 200)
    }
    const filtered = await (await reviewRequest(DB, 'GET', undefined, { query: `?hotelId=${receipt.hotelId}` })).json()
    assert.equal(filtered.total, 5)
    assert.equal(filtered.averageRating, 4)
    assert.equal(filtered.reviews[0].hotelId, receipt.hotelId)
    assert.equal(filtered.reviews[0].reviewerName, 'Hotel guest')
    assert.equal(filtered.reviews[0].bookingId, '')
    assert.equal(filtered.reviews[0].title, '')
    const listing = await (await hotelRequest(DB, bucket, 'GET', undefined)).json()
    assert.equal(listing.hotels[0].hotelId, receipt.hotelId)
    assert.equal(listing.hotels[0].averageRating, 4)
    assert.equal(listing.hotels[0].reviewCount, 5)
    const unavailable = { ...rating, id: crypto.randomUUID(), hotelId: 'AVELOF_HTL_99999SRG' }
    assert.equal((await reviewRequest(DB, 'POST', unavailable)).status, 404)
  } finally { DB.sqlite.close() }
})

test('owner can hide and restore a review with its full public booking ID without marking it verified', async () => {
  const DB = database()
  try {
    const input = { ...reviewPayload(), bookingId: 'AVELOF_PRM_12345', rating: 1 }
    await reviewRequest(DB, 'POST', input)
    const login = await access(DB, { action: 'admin-login', code: '123456789012345678901234567890123456789012345678' })
    const Cookie = login.headers.get('Set-Cookie').split(';')[0]
    const admin = await reviewRequest(DB, 'GET', undefined, { query: '?scope=admin&status=all', headers: { Cookie } })
    const listingAdmin = await admin.json()
    assert.equal(listingAdmin.reviews[0].status, 'published')
    assert.equal(listingAdmin.reviews[0].bookingId, input.bookingId)
    assert.equal(listingAdmin.reviews[0].reviewText, input.reviewText)
    const listing = await (await reviewRequest(DB, 'GET')).json()
    assert.equal(listing.total, 1)
    assert.equal(listing.averageRating, 1)
    assert.equal(listing.reviews[0].reviewText, input.reviewText)
    assert.equal(listing.reviews[0].bookingId, input.bookingId)
    assert.equal(listing.reviews[0].payload_hash, undefined)
    assert.equal(listing.reviews[0].verified, undefined)
    assert.equal((await reviewRequest(DB, 'PATCH', { id: input.id, status: 'rejected', version: 0 }, { headers: { Cookie } })).status, 200)
    assert.equal((await reviewRequest(DB, 'PATCH', { id: input.id, status: 'pending', version: 0 }, { headers: { Cookie } })).status, 409)
    assert.equal((await (await reviewRequest(DB, 'GET')).json()).total, 0)
    assert.equal((await reviewRequest(DB, 'PATCH', { id: input.id, status: 'published', version: 1 }, { headers: { Cookie } })).status, 200)
    assert.equal((await (await reviewRequest(DB, 'GET')).json()).total, 1)
  } finally { DB.sqlite.close() }
})

test('admin review categories and partner filters separate guest, driver and hotel reviews', async () => {
  const DB = database()
  try {
    const insert = DB.sqlite.prepare("INSERT INTO reviews (id, reviewer_name, experience, rating, review_text, publication_consent, payload_hash, status, driver_id, hotel_id) VALUES (?, 'Guest', 'Trip', 5, 'Review for filtering', 1, ?, ?, ?, ?)")
    const ids = Array.from({ length: 5 }, () => crypto.randomUUID())
    insert.run(ids[0], ids[0], 'published', null, null)
    insert.run(ids[1], ids[1], 'published', 'AVELOF-DRV-10001', null)
    insert.run(ids[2], ids[2], 'pending', 'AVELOF-DRV-10002', null)
    insert.run(ids[3], ids[3], 'published', null, 'AVELOF_HTL_10001SRG')
    insert.run(ids[4], ids[4], 'rejected', null, 'AVELOF_HTL_10002SRG')
    const login = await access(DB, { action: 'admin-login', code: '123456789012345678901234567890123456789012345678' })
    const Cookie = login.headers.get('Set-Cookie').split(';')[0]
    for (const [filter, expected] of [
      ['category=guest', [ids[0]]],
      ['category=driver', [ids[1], ids[2]]],
      ['category=hotel', [ids[3], ids[4]]],
      ['category=driver&driverId=AVELOF-DRV-10002', [ids[2]]],
      ['category=hotel&hotelId=AVELOF_HTL_10002SRG', [ids[4]]],
      ['category=driver&status=published', [ids[1]]],
      ['category=hotel&hotelId=AVELOF_HTL_99999SRG', []],
    ]) {
      const response = await reviewRequest(DB, 'GET', undefined, { query: `?scope=admin&status=all&${filter}`, headers: { Cookie } })
      assert.equal(response.status, 200)
      const data = await response.json()
      assert.equal(data.total, expected.length)
      assert.deepEqual(data.reviews.map((review) => review.id).sort(), expected.sort())
    }
    assert.equal((await reviewRequest(DB, 'GET', undefined, { query: '?scope=admin&category=driver' })).status, 401)
    assert.equal((await reviewRequest(DB, 'GET', undefined, { query: '?category=guest' })).status, 400)
    assert.equal((await reviewRequest(DB, 'GET', undefined, { query: '?scope=admin&category=guest&driverId=AVELOF-DRV-10001', headers: { Cookie } })).status, 400)
  } finally { DB.sqlite.close() }
})

test('only the current admin session can permanently delete a review', async () => {
  const DB = database()
  try {
    const input = reviewPayload()
    assert.equal((await reviewRequest(DB, 'POST', input)).status, 201)
    const deletion = { id: input.id, version: 0 }
    assert.equal((await reviewRequest(DB, 'DELETE', deletion)).status, 401)
    const login = await access(DB, { action: 'admin-login', code: '123456789012345678901234567890123456789012345678' })
    const Cookie = login.headers.get('Set-Cookie').split(';')[0]
    assert.equal((await reviewRequest(DB, 'DELETE', deletion, { headers: { Cookie, Origin: 'https://other.test' } })).status, 403)
    assert.equal((await reviewRequest(DB, 'DELETE', { ...deletion, version: 1 }, { headers: { Cookie } })).status, 409)
    assert.equal(DB.sqlite.prepare('SELECT count(*) AS total FROM reviews').get().total, 1)
    const response = await reviewRequest(DB, 'DELETE', deletion, { headers: { Cookie } })
    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), { deleted: true, id: input.id })
    assert.equal(DB.sqlite.prepare('SELECT count(*) AS total FROM reviews').get().total, 0)
    assert.equal((await reviewRequest(DB, 'GET')).status, 200)
    assert.equal((await (await reviewRequest(DB, 'GET')).json()).total, 0)
  } finally { DB.sqlite.close() }
})

test('review validation, consent, spam limits, origin and size checks reject unsafe submissions', async () => {
  const DB = database()
  try {
    for (const change of [{ reviewerName: '' }, { rating: 0 }, { rating: 6 }, { reviewText: 'Too short' }, { publicationConsent: false }, { website: 'bot' }, { status: 'published' }, { submissionSource: 'owner_provided' }, { unexpected: 'field' }]) {
      assert.equal((await reviewRequest(DB, 'POST', { ...reviewPayload(), ...change })).status, 400)
    }
    assert.equal((await reviewRequest(DB, 'POST', reviewPayload(), { headers: { Origin: 'https://evil.test' } })).status, 403)
    assert.equal((await reviewRequest(DB, 'POST', 'x'.repeat(12289))).status, 413)
    for (let count = 0; count < 3; count++) assert.equal((await reviewRequest(DB, 'POST', reviewPayload())).status, 201)
    assert.equal((await reviewRequest(DB, 'POST', reviewPayload())).status, 429)
    assert.equal((await reviewRequest(DB, 'GET', undefined, { query: '?page=-1' })).status, 400)
  } finally { DB.sqlite.close() }
})

test('review database failures never return a saved confirmation', async () => {
  const DB = { prepare() { throw new Error('Storage unavailable') } }
  const response = await reviewRequest(DB, 'POST', reviewPayload())
  assert.equal(response.status, 503)
  assert.equal((await response.json()).saved, undefined)
})

test('owner-approved reviews import into D1 unchanged, remain private where needed, and do not duplicate or override moderation', async () => {
  const DB = database()
  try {
    const imported = buildOwnerReviewImport()
    assert.equal(imported.count, 10)
    assert.equal(new Set(imported.ids).size, 10)
    DB.sqlite.exec(imported.sql)
    DB.sqlite.exec(imported.sql)
    assert.equal(DB.sqlite.prepare('SELECT count(*) AS total FROM reviews').get().total, 10)
    for (const [index, original] of ownerProvidedGuestReviews.entries()) {
      const saved = DB.sqlite.prepare('SELECT * FROM reviews WHERE id = ?').get(imported.ids[index])
      assert.equal(saved.reviewer_name, original.name)
      assert.equal(saved.booking_id, original.bookingId)
      assert.equal(saved.experience, original.packageName)
      assert.equal(saved.rating, original.rating)
      assert.equal(saved.title, original.reviewTitle)
      assert.equal(saved.review_text, original.reviewText)
      assert.equal(saved.review_month, ownerGuestReviewMonths[original.id])
      assert.equal(saved.submission_source, 'owner_provided')
      assert.equal(saved.status, 'published')
      assert.ok(saved.published_at)
    }
    const feed = await reviewRequest(DB, 'GET')
    const data = await feed.json()
    assert.equal(data.total, 10)
    assert.equal(data.reviews.length, 10)
    assert.equal(data.averageRating, 5)
    assert.deepEqual(data.reviews.map((review) => review.reviewMonth), ['2025-12', '2025-12', '2025-06', '2025-06', '2025-03', '2025-03', '2025-03', '2025-03', '2025-01', '2025-01'])
    for (const review of data.reviews) {
      assert.equal(review.bookingId, ownerProvidedGuestReviews.find((original) => original.name === review.reviewerName).bookingId)
      assert.equal(review.payload_hash, undefined)
      assert.equal(review.verified, undefined)
      assert.equal(review.source_key, undefined)
    }
    DB.sqlite.prepare("UPDATE reviews SET status = 'rejected', version = 1, published_at = NULL WHERE id = ?").run(imported.ids[0])
    DB.sqlite.exec(imported.sql)
    const hidden = DB.sqlite.prepare('SELECT status, version FROM reviews WHERE id = ?').get(imported.ids[0])
    assert.equal(hidden.status, 'rejected')
    assert.equal(hidden.version, 1)
    assert.equal((await (await reviewRequest(DB, 'GET')).json()).total, 9)
  } finally { DB.sqlite.close() }
})

test('deleting an owner review leaves a tombstone so a later import cannot restore it', () => {
  const DB = database()
  try {
    const imported = buildOwnerReviewImport()
    DB.sqlite.exec(imported.sql)
    DB.sqlite.prepare('DELETE FROM reviews WHERE id = ?').run(imported.ids[0])
    assert.equal(DB.sqlite.prepare('SELECT count(*) AS total FROM reviews WHERE id = ?').get(imported.ids[0]).total, 0)
    assert.equal(DB.sqlite.prepare('SELECT count(*) AS total FROM deleted_owner_review_sources WHERE source_key = ?').get('owner:guest-rating-1').total, 1)
    DB.sqlite.exec(imported.sql)
    assert.equal(DB.sqlite.prepare('SELECT count(*) AS total FROM reviews WHERE id = ?').get(imported.ids[0]).total, 0)
    assert.equal(DB.sqlite.prepare('SELECT count(*) AS total FROM reviews').get().total, 9)
  } finally { DB.sqlite.close() }
})

test('review-month migration corrects existing owner reviews without rewriting publication or moderation history', () => {
  const sqlite = new DatabaseSync(':memory:')
  try {
    const migrations = new URL('../../migrations/', import.meta.url)
    for (const migration of readdirSync(migrations).filter((name) => name.endsWith('.sql') && name < '0008').sort()) sqlite.exec(readFileSync(new URL(migration, migrations), 'utf8'))
    const imported = buildOwnerReviewImport()
    for (const [index, review] of ownerProvidedGuestReviews.entries()) {
      sqlite.prepare("INSERT INTO reviews (id, reviewer_name, booking_id, experience, rating, title, review_text, publication_consent, payload_hash, submission_source, source_key, status, version, published_at) VALUES (?, ?, ?, ?, ?, ?, ?, 1, 'existing-hash', 'owner_provided', ?, ?, 2, ?)")
        .run(imported.ids[index], review.name, review.bookingId, review.packageName, review.rating, review.reviewTitle, review.reviewText, `owner:${review.id}`, index === 0 ? 'rejected' : 'published', index === 0 ? null : '2026-10-01T10:00:00.000Z')
    }
    sqlite.exec(readFileSync(new URL('0008_review_months.sql', migrations), 'utf8'))
    const groups = sqlite.prepare('SELECT review_month, count(*) AS total FROM reviews GROUP BY review_month ORDER BY review_month').all().map((row) => [row.review_month, row.total])
    assert.deepEqual(groups, [['2025-01', 2], ['2025-03', 4], ['2025-06', 2], ['2025-12', 2]])
    for (const [index, review] of ownerProvidedGuestReviews.entries()) {
      const row = sqlite.prepare('SELECT * FROM reviews WHERE id = ?').get(imported.ids[index])
      assert.equal(row.review_month, ownerGuestReviewMonths[review.id])
      assert.equal(row.review_text, review.reviewText)
      assert.equal(row.status, index === 0 ? 'rejected' : 'published')
      assert.equal(row.published_at, index === 0 ? null : '2026-10-01T10:00:00.000Z')
      assert.equal(row.version, 3)
    }
  } finally { sqlite.close() }
})

test('request pricing migration preserves existing hotels, photos, reviews and reference numbers', () => {
  const DB = database('0032')
  try {
    const input = hotelPayload()
    const hotelId = 'AVELOF_HTL_10001GLM'
    const photoKey = `hotels/${input.id}/${crypto.randomUUID()}/0.jpg`
    DB.sqlite.prepare("INSERT INTO hotel_registrations (id, hotel_id, phone, contact_name, details_json, photo_keys_json, submitted_price, price, publication_consent, payload_hash) VALUES (?, ?, ?, ?, ?, ?, 5000, 4000, 1, 'hotel-hash')")
      .run(input.id, hotelId, input.phone, input.contactName, JSON.stringify(input), JSON.stringify([photoKey]))
    DB.sqlite.prepare('INSERT INTO registration_photos (photo_key, content) VALUES (?, ?)').run(photoKey, new Uint8Array([1]))
    DB.sqlite.prepare('INSERT INTO hotel_reference_numbers (registration_id, legacy_hotel_id) VALUES (?, ?)').run(input.id, 'legacy-id')
    DB.sqlite.prepare("INSERT INTO reviews (id, reviewer_name, experience, rating, review_text, publication_consent, payload_hash, status, hotel_id) VALUES (?, 'Guest', 'Hotel stay', 5, 'Review', 1, 'review-hash', 'published', ?)").run(crypto.randomUUID(), hotelId)
    DB.sqlite.exec(readFileSync(new URL('../../migrations/0032_hotel_request_pricing.sql', import.meta.url), 'utf8'))
    assert.deepEqual({ ...DB.sqlite.prepare('SELECT submitted_price, price FROM hotel_registrations WHERE id = ?').get(input.id) }, { submitted_price: 5000, price: 4000 })
    assert.equal(DB.sqlite.prepare('SELECT count(*) AS total FROM registration_photos WHERE photo_key = ?').get(photoKey).total, 1)
    assert.equal(DB.sqlite.prepare('SELECT count(*) AS total FROM reviews WHERE hotel_id = ?').get(hotelId).total, 1)
    assert.equal(DB.sqlite.prepare('SELECT legacy_hotel_id FROM hotel_reference_numbers WHERE registration_id = ?').get(input.id).legacy_hotel_id, 'legacy-id')
    assert.equal(DB.sqlite.prepare('PRAGMA foreign_key_check').all().length, 0)
    DB.sqlite.prepare('UPDATE hotel_registrations SET submitted_price = 0, price = 0 WHERE id = ?').run(input.id)
  } finally { DB.sqlite.close() }
})

test('hotel request pricing survives registration, owner editing and approval', async () => {
  const DB = database(), bucket = hotelBucket()
  try {
    const roomRates = [{ roomType: 'Deluxe', price: 0 }]
    const input = { ...hotelPayload(), price: 0, pricesOnRequest: true, roomRates, roomTypes: ['Deluxe'], totalRooms: 0, mealPlan: 'Room only', breakfastPrice: 0, dinnerPrice: 0, extraBedPrice: 0 }
    assert.equal(hotelSubmissionSchema.safeParse({ ...input, breakfastPrice: 500 }).success, false)
    const registration = await hotelRequest(DB, bucket, 'POST', input)
    assert.equal(registration.status, 201)
    const receipt = await registration.json()
    const lookup = () => hotelRequest(DB, bucket, 'POST', { identifier: receipt.hotelId, accessCode: receipt.accessCode }, { lookup: true })
    assert.equal((await (await lookup()).json()).hotel.pricesOnRequest, true)
    assert.equal((await hotelRequest(DB, bucket, 'POST', input, { handler: onHotelUpdateRequest, auth: { accessCode: receipt.accessCode, version: 0 }, photos: [] })).status, 200)
    const login = await access(DB, { action: 'admin-login', code: '123456789012345678901234567890123456789012345678' })
    const Cookie = login.headers.get('Set-Cookie').split(';')[0]
    const approval = { id: input.id, version: 1, status: 'approved', ownerNote: '', price: 0, roomRates, breakfastPrice: 0, dinnerPrice: 0, extraBedPrice: 0, pricesOnRequest: true }
    assert.equal((await hotelRequest(DB, bucket, 'PATCH', { ...approval, extraBedPrice: 100 }, { headers: { Cookie } })).status, 400)
    assert.equal((await hotelRequest(DB, bucket, 'PATCH', approval, { headers: { Cookie } })).status, 200)
    const published = (await (await hotelRequest(DB, bucket, 'GET')).json()).hotels[0]
    assert.equal(published.pricesOnRequest, true)
    assert.equal(published.price, 0)
    assert.equal(published.roomRates[0].price, 0)
    assert.equal(Object.hasOwn(published, 'phone'), false)
    assert.equal((await (await lookup()).json()).hotel.pricesOnRequest, true)
    assert.equal((await hotelRequest(DB, bucket, 'PATCH', { ...approval, version: 2, price: 2000, roomRates: [{ roomType: 'Deluxe', price: 2000 }], breakfastPrice: 200, dinnerPrice: 300, extraBedPrice: 400, pricesOnRequest: false }, { headers: { Cookie } })).status, 200)
    const repriced = (await (await hotelRequest(DB, bucket, 'GET')).json()).hotels[0]
    assert.equal(repriced.pricesOnRequest, true)
    assert.equal(repriced.price, 0)
    assert.equal(repriced.mealOptionsAvailable, true)
    assert.equal(repriced.extraBedAvailable, true)
  } finally { DB.sqlite.close() }
})

test('hotel enquiries save and validate individual extra-bed requests', async () => {
  const DB = database()
  try {
    const body = payload('hotel')
    Object.assign(body.fields, { roomCount: '2', extraBed: 'Included', extraBedRooms: '2' })
    assert.equal((await send(DB, body)).status, 201)
    const saved = JSON.parse(DB.sqlite.prepare('SELECT fields_json FROM enquiries WHERE reference = ?').get(body.reference).fields_json)
    assert.equal(saved.extraBedRooms, '2')
    for (const invalid of ['0', '3', '2,2', '1,101', '1,', '']) {
      assert.equal((await send(DB, { ...body, reference: payload().reference, fields: { ...body.fields, extraBedRooms: invalid } })).status, 400)
    }
    assert.equal((await send(DB, { ...body, reference: payload().reference, fields: { ...body.fields, extraBed: 'Not included' } })).status, 400)
    assert.equal((await send(DB, { ...body, reference: payload().reference, fields: { ...body.fields, roomCount: undefined } })).status, 400)
  } finally { DB.sqlite.close() }
})