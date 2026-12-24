import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { createAdminSession, createBookingUnlock } from '../_lib/enquiryAccess.ts'
import { onRequest } from './owner-bookings.ts'

test('owner bookings are private, validated, persistent, searchable and concurrency-safe', async () => {
  const sqlite = new DatabaseSync(':memory:')
  sqlite.exec(readFileSync(new URL('../../migrations/0035_owner_bookings.sql', import.meta.url), 'utf8'))
  const DB = { prepare(sql) {
    let args = []
    return {
      bind(...values) { args = values; return this },
      async first() { return sqlite.prepare(sql).get(...args) ?? null },
      async all() { return { results: sqlite.prepare(sql).all(...args) } },
    }
  } }
  const env = { DB, ENQUIRY_ACCESS_SECRET: 's'.repeat(40), ENQUIRY_ADMIN_CODE_HASH: 'a'.repeat(64) }
  const adminCookieHeader = `avelof_admin_local=${await createAdminSession(env)}`
  const cookie = `${adminCookieHeader}; avelof_bookings_local=${await createBookingUnlock(env)}`
  const base = {
    id: crypto.randomUUID(), reference: 'BK-42', guestName: 'Test Guest', phone: '9876543210', vehicle: 'Toyota Innova',
    startDate: '2027-01-05', endDate: '2027-01-07',
    days: [{ date: '2027-01-05', route: 'Srinagar' }, { date: '2027-01-06', route: 'Srinagar to Gulmarg' }, { date: '2027-01-07', route: 'Departure' }],
    stays: [{ hotel: 'Sample Hotel', checkIn: '2027-01-05', checkOut: '2027-01-07', total: 1200050, paid: 200025 }],
    total: 5000050, paid: 1000025, driverVehicleTotal: 900000, driverVehiclePaid: 300000, unionCabTotal: 30000,
  }
  async function send(method, body, options = {}) {
    return onRequest({ env, request: new Request('http://localhost/api/owner-bookings', {
      method, headers: { 'Content-Type': 'application/json', Origin: options.origin ?? 'http://localhost', ...(options.anonymous ? {} : { Cookie: options.locked ? adminCookieHeader : cookie }) }, body: JSON.stringify(body),
    }) })
  }
  try {
    let response = await send('POST', { action: 'list', page: 1, search: '', date: '', today: '2027-01-06' }, { anonymous: true })
    assert.equal(response.status, 401)
    assert.equal(response.headers.get('Cache-Control'), 'private, no-store')
    response = await send('POST', { action: 'list', page: 1, search: '', date: '', today: '2027-01-06' }, { locked: true })
    assert.equal(response.status, 403, 'Admin sign-in alone does not open bookings')
    assert.equal((await response.json()).unlockRequired, true)
    assert.equal((await send('POST', base, { origin: 'https://other.example' })).status, 403)
    assert.equal((await send('POST', { ...base, paid: base.total + 1 })).status, 400)
    assert.equal((await send('POST', { ...base, days: base.days.slice(0, 2) })).status, 400)
    assert.equal((await send('POST', { ...base, stays: [...base.stays, { ...base.stays[0], checkIn: '2027-01-06' }] })).status, 400)
    assert.equal((await send('POST', { ...base, stays: [{ ...base.stays[0], paid: base.stays[0].total + 1 }] })).status, 400)
    response = await send('POST', base)
    assert.equal(response.status, 201)
    assert.equal((await response.json()).booking.total, 5000050)
    assert.equal((await send('POST', base)).status, 200, 'A retry does not create another booking')
    const stored = JSON.parse(sqlite.prepare('SELECT details FROM owner_bookings WHERE id = ?').get(base.id).details)
    delete stored.stays[0].place
    sqlite.prepare('UPDATE owner_bookings SET details = ? WHERE id = ?').run(JSON.stringify(stored), base.id)
    assert.equal((await send('POST', { ...base, id: crypto.randomUUID(), reference: 'bk-42' })).status, 409)
    response = await send('POST', { action: 'list', page: 1, search: 'guest', date: '2027-01-06', today: '2027-01-06' })
    let result = await response.json()
    assert.equal(result.total, 1)
    assert.equal(result.bookings[0].days[1].route, 'Srinagar to Gulmarg')
    assert.equal(result.bookings[0].stays[0].place, '', 'Older saved stays without a place remain readable')
    response = await send('POST', { action: 'list', page: 1, search: '', date: '2027-01-08', today: '2027-01-06' })
    assert.equal((await response.json()).total, 0)
    const updated = { ...base, stays: [{ ...base.stays[0], place: 'Gulmarg' }], version: 0, paid: 1250025 }
    assert.equal((await send('PATCH', updated)).status, 200)
    assert.equal((await send('PATCH', updated)).status, 200, 'An identical update retry is safe')
    assert.equal((await send('PATCH', { ...updated, paid: 1500025 })).status, 409)
    response = await send('POST', { action: 'list', page: 1, search: 'BK-42', date: '', today: '2027-01-06' })
    result = await response.json()
    assert.equal(result.bookings[0].paid, 1250025)
    assert.equal(result.bookings[0].version, 1)
    assert.equal(result.bookings[0].stays[0].place, 'Gulmarg')
    assert.equal(sqlite.prepare('SELECT count(*) AS total FROM owner_bookings').get().total, 1)

    const exportRequest = { action: 'export', search: '', date: '' }
    response = await send('POST', exportRequest, { anonymous: true })
    assert.equal(response.status, 401)
    assert.equal(response.headers.get('Cache-Control'), 'private, no-store')
    assert.equal((await send('POST', exportRequest, { origin: 'https://other.example' })).status, 403)
    for (let index = 0; index < 30; index++) {
      const created = await send('POST', { ...base, id: crypto.randomUUID(), reference: `BATCH-${index}`, guestName: 'Batch Guest' })
      assert.equal(created.status, 201)
    }
    response = await send('POST', { ...exportRequest, search: 'batch', date: '2027-01-06' })
    assert.equal(response.headers.get('Cache-Control'), 'private, no-store')
    result = await response.json()
    assert.equal(result.bookings.length, 30, 'Exports include records beyond the first page')
    assert.ok(result.bookings.every(booking => booking.guestName === 'Batch Guest'))
    response = await send('POST', { ...exportRequest, search: 'batch', date: '2027-01-08' })
    assert.equal((await response.json()).bookings.length, 0)
    response = await send('POST', { ...exportRequest, id: base.id })
    result = await response.json()
    assert.equal(result.bookings.length, 1)
    assert.equal(result.bookings[0].paid, 1250025, 'Individual exports use current database values')
    assert.equal((await send('POST', { ...exportRequest, id: crypto.randomUUID() })).status, 404)

    const tripDays = (startDate, endDate) => {
      const days = []
      for (let time = Date.parse(`${startDate}T00:00:00Z`); time <= Date.parse(`${endDate}T00:00:00Z`); time += 86400000) days.push({ date: new Date(time).toISOString().slice(0, 10), route: 'Route' })
      return days
    }
    const orderedTrips = [
      ['ORD-CLOSED-OLD', '2026-11-01', '2026-11-03'],
      ['ORD-CLOSED-NEW', '2026-12-01', '2026-12-03'],
      ['ORD-CONFIRMED', '2027-02-01', '2027-02-03'],
      ['ORD-RUNNING', '2027-01-05', '2027-01-07'],
    ]
    for (const [reference, startDate, endDate] of orderedTrips) {
      const created = await send('POST', { ...base, id: crypto.randomUUID(), reference, startDate, endDate, days: tripDays(startDate, endDate), stays: [], total: 0, paid: 0 })
      assert.equal(created.status, 201)
    }
    response = await send('POST', { action: 'list', page: 1, search: 'ORD-', date: '', today: '2027-01-06' })
    result = await response.json()
    assert.deepEqual(result.bookings.map(booking => booking.reference), ['ORD-RUNNING', 'ORD-CONFIRMED', 'ORD-CLOSED-NEW', 'ORD-CLOSED-OLD'], 'Running first, then confirmed, then closed newest first')
  } finally { sqlite.close() }
})
