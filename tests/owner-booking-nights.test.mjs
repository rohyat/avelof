import assert from 'node:assert/strict'
import { test } from 'node:test'
import { bookingStatus, nightDates, nightRowsFromStays, staysFromNights } from '../src/services/ownerBookingNights.ts'

test('consecutive nights at one hotel merge into a single stay', () => {
  const stays = staysFromNights([
    { date: '2027-01-05', location: 'Srinagar', hotel: 'Sample Hotel', total: 600000, paid: 100000 },
    { date: '2027-01-06', location: 'Srinagar', hotel: 'Sample Hotel', total: 600000, paid: 100000 },
    { date: '2027-01-07', location: 'Gulmarg', hotel: 'Hill Hotel', total: 300000, paid: 0 },
  ])
  assert.deepEqual(stays, [
    { hotel: 'Sample Hotel', place: 'Srinagar', checkIn: '2027-01-05', checkOut: '2027-01-07', total: 1200000, paid: 200000 },
    { hotel: 'Hill Hotel', place: 'Gulmarg', checkIn: '2027-01-07', checkOut: '2027-01-08', total: 300000, paid: 0 },
  ])
})

test('a night without a hotel breaks the stay into separate stays', () => {
  const stays = staysFromNights([
    { date: '2027-01-05', location: 'Srinagar', hotel: 'Sample Hotel', total: 100, paid: 0 },
    { date: '2027-01-06', location: '', hotel: '', total: 0, paid: 0 },
    { date: '2027-01-07', location: 'Srinagar', hotel: 'Sample Hotel', total: 100, paid: 0 },
  ])
  assert.equal(stays.length, 2)
  assert.equal(stays[1].checkIn, '2027-01-07')
})

test('saved stays expand back into one row per night with amounts on the first night', () => {
  const stays = [{ hotel: 'Sample Hotel', place: 'Srinagar', checkIn: '2027-01-05', checkOut: '2027-01-07', total: 1200000, paid: 200000 }]
  const rows = nightRowsFromStays(nightDates('2027-01-05', '2027-01-07'), stays)
  assert.deepEqual(rows, [
    { date: '2027-01-05', location: 'Srinagar', hotel: 'Sample Hotel', total: 1200000, paid: 200000 },
    { date: '2027-01-06', location: 'Srinagar', hotel: 'Sample Hotel', total: 0, paid: 0 },
  ])
})

test('nights exclude the departure day', () => {
  assert.deepEqual(nightDates('2027-01-05', '2027-01-07'), ['2027-01-05', '2027-01-06'])
})

test('booking status follows the dates', () => {
  assert.equal(bookingStatus('2027-01-05', '2027-01-07', '2027-01-04'), 'confirmed')
  assert.equal(bookingStatus('2027-01-05', '2027-01-07', '2027-01-05'), 'running')
  assert.equal(bookingStatus('2027-01-05', '2027-01-07', '2027-01-07'), 'running')
  assert.equal(bookingStatus('2027-01-05', '2027-01-07', '2027-01-08'), 'completed')
})
