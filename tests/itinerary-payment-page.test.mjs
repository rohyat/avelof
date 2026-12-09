import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { test } from 'node:test'
import { createItineraryDraft } from '../src/data/itineraryBuilder.ts'
import { buildEditableItineraryPdf } from '../src/services/builderItineraryPdf.ts'
import { itineraryUpiUrl } from '../src/services/itineraryPayment.ts'

const itineraryPayment = { accountName: 'Test Owner', bankName: 'HDFC', accountNumber: '123456789012', ifsc: 'TEST0123456', upiId: 'test@example' }

test('UPI link identifies the configured recipient without a pre-filled amount', () => {
  const uri = new URL(itineraryUpiUrl(itineraryPayment))
  assert.equal(uri.protocol, 'upi:')
  assert.equal(uri.host, 'pay')
  assert.equal(uri.searchParams.get('pa'), itineraryPayment.upiId)
  assert.equal(uri.searchParams.get('pn'), itineraryPayment.accountName)
  assert.equal(uri.searchParams.get('cu'), 'INR')
  assert.equal(uri.searchParams.has('am'), false)
})

test('custom PDF places payment details and UPI link before its final page', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async path => path === '/api/itinerary-payment'
    ? Response.json(itineraryPayment)
    : new Response(await readFile(new URL(`../public${path}`, import.meta.url)))
  try {
    const draft = createItineraryDraft()
    Object.assign(draft, { guestName: 'Test Guest', roomsPerNight: 1, roomTypes: ['Double'], roomExtraBeds: [false] })
    const pdf = await buildEditableItineraryPdf(draft, [])
    const pageCount = pdf.getNumberOfPages()
    const paymentPage = pdf.internal.pages[pageCount - 1].join('\n')
    const finalPage = pdf.internal.pages[pageCount].join('\n')
    for (const value of ['PAYMENT DETAILS', itineraryPayment.accountName, itineraryPayment.bankName, itineraryPayment.accountNumber, itineraryPayment.ifsc, itineraryPayment.upiId]) {
      assert.ok(paymentPage.includes(value), `Payment page includes ${value}`)
    }
    assert.ok(paymentPage.includes('Payment does not confirm a booking.'))
    assert.ok(paymentPage.includes(`AVELOF is personally managed by its owner, ${itineraryPayment.accountName}.`))
    assert.ok(Object.values(pdf.internal.collections.addImage_images).some(image => image.alias === '/app-icon-512.png'))
    assert.ok(Object.values(pdf.internal.collections.addImage_images).some(image => image.alias === '/images/hdfc-bank.png'))
    assert.ok(Object.values(pdf.internal.collections.addImage_images).some(image => image.alias === '/images/upi.png'))
    for (const logo of ['/images/phonepe.png', '/images/google-pay.png', '/images/paytm.png']) {
      assert.ok(Object.values(pdf.internal.collections.addImage_images).some(image => image.alias === logo), `${logo} is embedded`)
    }
    assert.ok(finalPage.includes('Your next chapter?'))
    assert.ok(finalPage.includes('Follow our journey.'))
    assert.doesNotMatch(finalPage, /3% off/i)
    const urls = pdf.getPageInfo(pageCount - 1).pageContext.annotations.filter(annotation => annotation.type === 'link').map(annotation => annotation.options.url)
    assert.ok(urls.includes(itineraryUpiUrl(itineraryPayment)))
    if (process.env.AVELOF_PAYMENT_TEST_PDF) await writeFile(process.env.AVELOF_PAYMENT_TEST_PDF, Buffer.from(pdf.output('arraybuffer')))
  } finally { globalThis.fetch = originalFetch }
})

test('day photos stay at most 48mm high without removing route information', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async path => path === '/api/itinerary-payment'
    ? Response.json(itineraryPayment)
    : new Response(await readFile(new URL(`../public${path}`, import.meta.url)))
  try {
    const draft = createItineraryDraft()
    Object.assign(draft, { guestName: 'Test Guest', roomsPerNight: 1, roomTypes: ['Double'], roomExtraBeds: [false] })
    draft.days[1].destination = 'Jammu'
    draft.days[1].detail = 'Enjoy the journey and scenic views along the way. '.repeat(5)
    const pdf = await buildEditableItineraryPdf(draft, [])
    const pages = pdf.internal.pages.slice(1).map(page => page.join('\n'))
    const dayPages = pages.filter(page => page.includes('YOUR DAY-BY-DAY JOURNEY'))
    const clips = dayPages.flatMap(page => [...page.matchAll(/([\d.]+) ([\d.]+) ([\d.]+) (-[\d.]+) re\nW\n/g)])
    const photoClips = clips.filter(clip => Math.abs(Number(clip[3]) / pdf.internal.scaleFactor - 75) < 0.01)
    assert.equal(photoClips.length, draft.days.length)
    for (const clip of photoClips) assert.ok(Math.abs(Number(clip[4])) / pdf.internal.scaleFactor <= 48.01)
    assert.ok(dayPages.some(page => page.includes('Jammu')))
    assert.ok(dayPages.some(page => page.includes('ILLUSTRATIVE KASHMIR SCENERY')))
  } finally { globalThis.fetch = originalFetch }
})
