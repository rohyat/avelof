import assert from 'node:assert/strict'
import test from 'node:test'
import { bookingSummary, partnerTotals, settledAmounts } from '../src/services/ownerBookingMoney.ts'

const base = {
  startDate: '2027-01-05', endDate: '2027-01-07', total: 100000, paid: 40000,
  stays: [{ total: 30000, paid: 10000 }], driverVehicleTotal: 9000, driverVehiclePaid: 3000,
  unionCabTotal: 300, extraCharges: 500, settleOnComplete: true,
}

test('completed bookings with untouched payments settle to full amounts', () => {
  const amounts = settledAmounts(base, '2027-01-08')
  assert.equal(amounts.guestPaid, 100000)
  assert.deepEqual(amounts.hotelPaid, [30000])
  assert.equal(amounts.driverVehiclePaid, 9000)
})

test('manually entered payments are kept when a booking completes', () => {
  const amounts = settledAmounts({ ...base, settleOnComplete: false }, '2027-01-08')
  assert.equal(amounts.guestPaid, 40000)
  assert.deepEqual(amounts.hotelPaid, [10000])
  assert.equal(amounts.driverVehiclePaid, 3000)
})

test('running bookings keep entered payments', () => {
  const amounts = settledAmounts(base, '2027-01-06')
  assert.equal(amounts.guestPaid, 40000)
  assert.equal(amounts.driverVehiclePaid, 3000)
})

test('summary charges are hotels, cabs with union cabs, and extra charges; profit is sales minus charges', () => {
  const summary = bookingSummary([base, { ...base, settleOnComplete: false, total: 50000 }])
  assert.equal(summary.sales, 150000)
  assert.equal(summary.hotelCost, 60000)
  assert.equal(summary.cabCost, 18600)
  assert.equal(summary.extraCharges, 1000)
  assert.equal(summary.charges, 60000 + 18600 + 1000)
  assert.equal(summary.profit, 150000 - summary.charges)
})

test('partner totals list hotel and vehicle amounts without union cabs, ignoring name case', () => {
  const bookings = [
    { ...base, vehicle: 'Innova', stays: [{ hotel: 'Lake View', total: 30000, paid: 10000, checkIn: '2027-01-05', checkOut: '2027-01-06', place: '' }] },
    { ...base, settleOnComplete: false, vehicle: 'innova', stays: [{ hotel: 'lake view', total: 20000, paid: 5000, checkIn: '2027-01-05', checkOut: '2027-01-06', place: '' }] },
  ]
  const totals = partnerTotals(bookings, '2027-01-08')
  assert.deepEqual(totals.hotels, [{ name: 'Lake View', total: 50000, paid: 30000 + 5000 }])
  assert.deepEqual(totals.vehicles, [{ name: 'Innova', total: 18000, paid: 9000 + 3000 }])
})
