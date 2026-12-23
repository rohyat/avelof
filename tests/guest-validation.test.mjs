import assert from 'node:assert/strict'
import { test } from 'node:test'
import { guestCreateSchema, guestFieldsSchema, guestRecordSchema } from '../src/services/guestSchema.ts'

const base = {
  name: 'Test Guest',
  phone: '+91 98765 43210',
  startDate: '2026-12-25',
  endDate: '2026-12-29',
  ticketsBooked: 'yes',
  days: 5,
  people: 2,
  pricePerPerson: 12500.5,
  comment: '',
}

test('guest form accepts common phone formats and empty dates', () => {
  for (const phone of ['+91 98765 43210', '+91 9876543210', '98765 43210', '098765 43210', '(+91) 98765 43210']) {
    assert.equal(guestFieldsSchema.safeParse({ ...base, phone }).success, true, phone)
  }
  assert.equal(guestFieldsSchema.safeParse({ ...base, startDate: '', endDate: '' }).success, true)
})

test('guest form rejects letters in phone and unknown fields', () => {
  assert.equal(guestFieldsSchema.safeParse({ ...base, phone: '98765 4321O' }).success, false)
  assert.equal(guestFieldsSchema.safeParse({ ...base, foo: 1 }).success, false)
})

test('guest form rejects prices with more than two decimals with a clear message', () => {
  const result = guestFieldsSchema.safeParse({ ...base, pricePerPerson: 10.123 })
  assert.equal(result.success, false)
  assert.equal(result.error.issues[0].message, 'Price per person can have at most two decimal places.')
})

test('create and stored record shapes accept a valid guest', () => {
  const id = '3f1c9a2e-7b4d-4c8e-9a1f-2b3c4d5e6f70'
  assert.equal(guestCreateSchema.safeParse({ ...base, id }).success, true)
  const record = { ...base, id, version: 0, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z', phone: '9876543210' }
  assert.equal(guestRecordSchema.safeParse(record).success, true)
  assert.equal(guestRecordSchema.safeParse({ ...record, startDate: '', endDate: '' }).success, true)
})
