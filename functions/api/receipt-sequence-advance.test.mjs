import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { onRequest } from './receipt-sequence.ts'
import { createAdminSession } from '../_lib/enquiryAccess.ts'

test('only the owner can atomically increase the shared next receipt number', async () => {
  const sqlite = new DatabaseSync(':memory:')
  sqlite.exec(readFileSync(new URL('../../migrations/0031_payment_receipt_sequence.sql', import.meta.url), 'utf8'))
  const DB = { prepare: sql => ({
    first: async () => sqlite.prepare(sql).get() ?? null,
    bind: (...args) => ({ first: async () => sqlite.prepare(sql).get(...args) ?? null }),
  }) }
  const env = { DB, ENQUIRY_ACCESS_SECRET: 's'.repeat(40), ENQUIRY_ADMIN_CODE_HASH: 'a'.repeat(64) }
  const cookie = `__Host-avelof_admin=${await createAdminSession(env)}`
  const request = (method, body, origin = 'https://avelof.test', session = cookie) => onRequest({
    env, request: new Request('https://avelof.test/api/receipt-sequence', {
      method, headers: { Origin: origin, 'Sec-Fetch-Site': 'same-origin', Cookie: session },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
  })
  try {
    assert.equal((await request('PATCH', { sequence: 1100 }, 'https://other.test')).status, 403)
    assert.equal((await request('PATCH', { sequence: 1100 }, 'https://avelof.test', '')).status, 401)
    for (const body of [{ sequence: '1100' }, { sequence: 1.5 }, { sequence: 1100, extra: true }, {}]) {
      assert.equal((await request('PATCH', body)).status, 400)
    }
    assert.equal((await request('PATCH', { sequence: 1052 })).status, 409)
    assert.deepEqual(await (await request('PATCH', { sequence: 1100 })).json(), { sequence: 1100 })
    assert.deepEqual(await (await request('GET')).json(), { sequence: 1100 })
    assert.equal((await request('PATCH', { sequence: 1099 })).status, 409)
    assert.deepEqual(await (await request('POST')).json(), { sequence: 1100 })
    assert.equal((await request('PATCH', { sequence: 1101 })).status, 409)
    assert.deepEqual(await (await request('POST')).json(), { sequence: 1101 })
  } finally { sqlite.close() }
})
