import assert from 'node:assert/strict'
import test from 'node:test'
import { bookingSummary, settledAmounts } from '../src/services/ownerBookingMoney.ts'

const base = {
  startDate: '2027-01-05', endDate: '2027-01-07', total: 100000, paid: 40000,
  stays: [{ total: 30000, paid: 10000 }], driverTotal: 5000, driverPaid: 2000,
  vehicleTotal: 4000, vehiclePaid: 1000, extraCharges: 500, settleOnComplete: true,
}

test('completed bookings with untouched payments settle to full amounts', () => {
  const amounts = settledAmounts(base, '2027-01-08')
  assert.equal(amounts.guestPaid, 100000)
  assert.deepEqual(amounts.hotelPaid, [30000])
  assert.equal(amounts.driverPaid, 5000)
  assert.equal(amounts.vehiclePaid, 4000)
})

test('manually entered payments are kept when a booking completes', () => {
  const amounts = settledAmounts({ ...base, settleOnComplete: false }, '2027-01-08')
  assert.equal(amounts.guestPaid, 40000)
  assert.deepEqual(amounts.hotelPaid, [10000])
  assert.equal(amounts.driverPaid, 2000)
})

test('running bookings keep entered payments', () => {
  const amounts = settledAmounts(base, '2027-01-06')
  assert.equal(amounts.guestPaid, 40000)
  assert.equal(amounts.driverPaid, 2000)
})

test('summary profit is sales minus hotels, driver and vehicle payments, and extra charges', () => {
  const summary = bookingSummary([base, { ...base, settleOnComplete: false, total: 50000 }], '2027-01-06')
  assert.equal(summary.sales, 150000)
  assert.equal(summary.hotelPaid, 20000)
  assert.equal(summary.driverVehiclePaid, 6000)
  assert.equal(summary.extraCharges, 1000)
  assert.equal(summary.profit, 150000 - 20000 - 6000 - 1000)
})
