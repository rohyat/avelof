import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { jsPDF } from 'jspdf'
import { buildBookingsPdf } from '../src/services/ownerBookingExport.ts'

test('booking PDF includes all details and wraps long notes across pages', async () => {
  const originalFetch = globalThis.fetch
  const font = await readFile(new URL('../public/hind-Hind-Regular.ttf', import.meta.url))
  globalThis.fetch = async () => new Response(font)
  const operations = []
  const event = ['initialized', function () {
    const text = this.text
    this.text = function (value, x, y, ...rest) {
      operations.push({ value, y, page: this.getCurrentPageInfo().pageNumber })
      return text.call(this, value, x, y, ...rest)
    }
  }]
  jsPDF.API.events.push(event)
  const note = Array.from({ length: 130 }, (_, index) => `note${index}`).join(' ')
  const booking = {
    reference: 'BK-42', guestName: 'Test Guest', phone: '9876543210', vehicle: 'Toyota Innova',
    startDate: '2027-01-05', endDate: '2027-01-07', total: 5000050, paid: 1000025,
    unionCabTotal: 30000, driverVehicleTotal: 900000, driverVehiclePaid: 300000, extraCharges: 0,
    days: [{ date: '2027-01-05', route: note }],
    stays: [{ hotel: 'Sample Hotel', place: 'Gulmarg', checkIn: '2027-01-05', checkOut: '2027-01-07', total: 1200050, paid: 200025 }],
  }
  try {
    const pdf = await buildBookingsPdf([booking, booking, booking, booking])
    assert.ok(Buffer.from(pdf.output('arraybuffer')).subarray(0, 5).equals(Buffer.from('%PDF-')))
    assert.ok(pdf.getNumberOfPages() > 1)
    const text = operations.map(operation => operation.value).join(' ')
    for (const value of ['Test Guest', '9876543210', 'note0 note1', 'Union cab price: INR 300.00', 'Sample Hotel', 'Place: Gulmarg', '40,000.25', '10,000.25']) assert.ok(text.includes(value), value)
    for (let index = 0; index < 130; index++) assert.equal((text.match(new RegExp(`\\bnote${index}\\b`, 'g')) ?? []).length, 4, `note${index} is preserved for all bookings`)
    assert.ok(operations.every(operation => operation.y <= pdf.internal.pageSize.getHeight() - 16), 'Text stays within the page')
  } finally {
    jsPDF.API.events.splice(jsPDF.API.events.indexOf(event), 1)
    globalThis.fetch = originalFetch
  }
})

test('PDF reports an unavailable font instead of producing an incomplete file', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () => new Response('', { status: 503 })
  try {
    await assert.rejects(buildBookingsPdf([]), /Could not load the font/)
  } finally { globalThis.fetch = originalFetch }
})
