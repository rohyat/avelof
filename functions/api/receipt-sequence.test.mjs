import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { onRequest } from './receipt-sequence.ts'
import { createAdminSession } from '../_lib/enquiryAccess.ts'

class ReceiptDatabase {
  sqlite = new DatabaseSync(':memory:')
  failAfterReservation = false

  constructor() {
    this.sqlite.exec(readFileSync(new URL('../../migrations/0031_payment_receipt_sequence.sql', import.meta.url), 'utf8'))
  }

  prepare(sql) {
    const first = async (...values) => {
      const row = this.sqlite.prepare(sql).get(...values) ?? null
      if (this.failAfterReservation) {
        this.failAfterReservation = false
        throw new Error('Response lost after reservation')
      }
      return row
    }
    return { first: () => first(), bind: (...values) => ({ first: () => first(...values) }) }
  }
}

async function ownerEnv(DB) {
  const env = { DB, ENQUIRY_ACCESS_SECRET: 's'.repeat(40), ENQUIRY_ADMIN_CODE_HASH: 'a'.repeat(64) }
  return { env, cookie: `__Host-avelof_admin=${await createAdminSession(env)}` }
}

function reserve({ env, cookie }, { method = 'POST', origin = 'https://avelof.test', anonymous = false, site = 'same-origin', body } = {}) {
  return onRequest({ env, request: new Request('https://avelof.test/api/receipt-sequence', {
    method, headers: { Origin: origin, 'Sec-Fetch-Site': site, ...(anonymous ? {} : { Cookie: cookie }), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  }) })
}

test('owner can atomically reserve a chosen receipt number without reusing earlier numbers', async () => {
  const DB = new ReceiptDatabase()
  try {
    const owner = await ownerEnv(DB)
    assert.equal((await reserve(owner, { body: { sequence: 1100 }, anonymous: true })).status, 401)
    assert.equal((await reserve(owner, { body: { sequence: 1100 }, origin: 'https://other.test' })).status, 403)
    for (const body of [{ sequence: 1 }, { sequence: '1100' }, { sequence: 1100.5 }, { sequence: 1100, extra: true }, {}]) assert.equal((await reserve(owner, { body })).status, 400)
    assert.deepEqual(await (await reserve(owner, { body: { sequence: 1100 } })).json(), { sequence: 1100 })
    assert.equal((await reserve(owner, { body: { sequence: 1100 } })).status, 409)
    assert.equal((await reserve(owner, { body: { sequence: 1052 } })).status, 409)
    assert.deepEqual(await (await reserve(owner, { method: 'GET' })).json(), { sequence: 1101 })
    const concurrent = await Promise.all([reserve(owner, { body: { sequence: 1200 } }), reserve(owner, { body: { sequence: 1200 } })])
    assert.deepEqual(concurrent.map(response => response.status).sort(), [200, 409])
    assert.deepEqual(await (await reserve(owner)).json(), { sequence: 1201 })
  } finally { DB.sqlite.close() }
})

test('D1 numbering starts after 1051 and atomic reservations stay unique across simultaneous owner sessions', async () => {
  const DB = new ReceiptDatabase()
  try {
    const owners = [await ownerEnv(DB), await ownerEnv(DB)]
    const responses = await Promise.all(Array.from({ length: 50 }, (_, index) => reserve(owners[index % 2])))
    const sequences = []
    for (const response of responses) {
      assert.equal(response.status, 200)
      assert.equal(response.headers.get('Cache-Control'), 'private, no-store')
      const data = await response.json()
      assert.deepEqual(Object.keys(data), ['sequence'])
      sequences.push(data.sequence)
    }
    assert.deepEqual(sequences.sort((a, b) => a - b), Array.from({ length: 50 }, (_, index) => 1052 + index))
    const freshSession = await ownerEnv(DB)
    assert.deepEqual(await (await reserve(freshSession)).json(), { sequence: 1102 })
  } finally { DB.sqlite.close() }
})

test('unauthorized, cross-origin and unsupported requests cannot consume numbers', async () => {
  const DB = new ReceiptDatabase()
  try {
    const owner = await ownerEnv(DB)
    for (const [options, status] of [
      [{ anonymous: true }, 401],
      [{ origin: 'https://other.test' }, 403],
      [{ origin: '' }, 403],
      [{ site: 'cross-site' }, 403],
      [{ method: 'GET', anonymous: true }, 401],
      [{ method: 'DELETE' }, 405],
    ]) assert.equal((await reserve(owner, options)).status, status)
    assert.deepEqual(await (await reserve(owner)).json(), { sequence: 1052 })
  } finally { DB.sqlite.close() }
})

test('reading the next number does not reserve it', async () => {
  const DB = new ReceiptDatabase()
  try {
    const owner = await ownerEnv(DB)
    assert.deepEqual(await (await reserve(owner, { method: 'GET' })).json(), { sequence: 1052 })
    assert.deepEqual(await (await reserve(owner, { method: 'GET' })).json(), { sequence: 1052 })
    assert.deepEqual(await (await reserve(owner)).json(), { sequence: 1052 })
    assert.deepEqual(await (await reserve(owner, { method: 'GET' })).json(), { sequence: 1053 })
  } finally { DB.sqlite.close() }
})

test('an empty request body still reserves the next automatic number', async () => {
  const DB = new ReceiptDatabase()
  try {
    const owner = await ownerEnv(DB)
    const response = await onRequest({ env: owner.env, request: new Request('https://avelof.test/api/receipt-sequence', { method: 'POST', headers: { Origin: 'https://avelof.test', Cookie: owner.cookie }, body: '' }) })
    assert.deepEqual(await response.json(), { sequence: 1052 })
    assert.deepEqual(await (await reserve(owner)).json(), { sequence: 1053 })
  } finally { DB.sqlite.close() }
})

test('lost responses skip their reserved number instead of reissuing it', async () => {
  const DB = new ReceiptDatabase()
  try {
    const owner = await ownerEnv(DB)
    DB.failAfterReservation = true
    const failed = await reserve(owner)
    assert.equal(failed.status, 503)
    assert.match((await failed.json()).error, /reserved number may have been skipped/)
    assert.deepEqual(await (await reserve(owner)).json(), { sequence: 1053 })
  } finally { DB.sqlite.close() }
})

test('a lost manual reservation response cannot cause the chosen number to be reused', async () => {
  const DB = new ReceiptDatabase()
  try {
    const owner = await ownerEnv(DB)
    DB.failAfterReservation = true
    assert.equal((await reserve(owner, { body: { sequence: 1100 } })).status, 503)
    assert.equal((await reserve(owner, { body: { sequence: 1100 } })).status, 409)
    assert.deepEqual(await (await reserve(owner, { method: 'GET' })).json(), { sequence: 1101 })
  } finally { DB.sqlite.close() }
})

test('missing storage, missing migration, exhausted counters and invalid results fail without a local fallback', async () => {
  assert.equal((await reserve(await ownerEnv(undefined))).status, 503)
  assert.equal((await reserve(await ownerEnv({ prepare: (sql) => sql.includes('owner_credentials') ? { bind: () => ({ first: async () => null }) } : { first: async () => ({ sequence: 1050 }) } }))).status, 503)
  const DB = new ReceiptDatabase()
  try {
    const owner = await ownerEnv(DB)
    DB.sqlite.exec('UPDATE payment_receipt_sequence SET last_number = 9007199254740991')
    assert.equal((await reserve(owner)).status, 503)
    assert.equal(DB.sqlite.prepare('SELECT last_number FROM payment_receipt_sequence').get().last_number, Number.MAX_SAFE_INTEGER)
    DB.sqlite.exec('DROP TABLE payment_receipt_sequence')
    assert.equal((await reserve(owner)).status, 503)
  } finally { DB.sqlite.close() }
})
