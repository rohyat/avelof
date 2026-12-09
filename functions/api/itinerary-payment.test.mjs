import assert from 'node:assert/strict'
import { test } from 'node:test'
import { onRequest } from './itinerary-payment.ts'
import { createAdminSession, hashText } from '../_lib/enquiryAccess.ts'

test('payment configuration is available only to signed-in admins and never cached', async () => {
  const payment = { accountName: 'Test Owner', bankName: 'Test Bank', accountNumber: '123456789012', ifsc: 'TEST0123456', upiId: 'test@example' }
  const env = {
    ENQUIRY_ACCESS_SECRET: 'test-secret-with-more-than-thirty-two-characters',
    ENQUIRY_ADMIN_CODE_HASH: await hashText('123456789012345678901234567890123456789012345678'),
    ITINERARY_PAYMENT_DETAILS: JSON.stringify(payment),
  }
  const token = await createAdminSession(env)
  const request = (method, cookie = true, overrides = {}) => onRequest({
    env: { ...env, ...overrides },
    request: new Request('https://avelof.test/api/itinerary-payment', { method, headers: cookie ? { Cookie: `__Host-avelof_admin=${token}` } : {} }),
  })
  assert.equal((await request('GET', false)).status, 401)
  assert.equal((await request('POST')).status, 405)
  const response = await request('GET')
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('Cache-Control'), 'private, no-store')
  assert.deepEqual(await response.json(), payment)
  for (const value of ['', '{', '{}']) {
    const invalid = await request('GET', true, { ITINERARY_PAYMENT_DETAILS: value })
    assert.equal(invalid.status, 503)
    assert.equal(invalid.headers.get('Cache-Control'), 'private, no-store')
  }
})
