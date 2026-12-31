import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { arrivalDay, changeArrivalPlan, changeItineraryMeals, createItineraryDraft, destinationByName, destinationDay, destinationImages, eligibleStayHotels, getActivityLabels, getPackagePricing, groupedStayHotels, itineraryBuilderDestinations, itineraryMealChoice, itineraryPackageDetails, itineraryPdfFilename, itineraryStays, overnightOptions, resizeItinerary, selectedStayHotels, shikaraDurationLabel, stayDisplayName, suggestedOvernightForDestination, synchronizeActivityGuests, synchronizeItinerary, updateDayPlan } from '../src/data/itineraryBuilder.ts'
import { destinations, rentalCars } from '../src/data/catalog.ts'
import { itineraryContact } from '../src/config.ts'
import { itineraryDraftSchema } from '../src/services/itineraryBuilderSchema.ts'
import { itineraryTerms } from '../src/data/itineraryTerms.ts'
import { buildEditableItineraryPdf as buildPdf } from '../src/services/builderItineraryPdf.ts'
import { formatItineraryRouteLeg, itineraryRouteLegs, routeEstimate } from '../src/data/itineraryRoutes.ts'
import { changeStayHotelTier } from '../src/data/itineraryBuilder.ts'

const testPayment = { accountName: 'Test Owner', bankName: 'Test Bank', accountNumber: '123456789012', ifsc: 'TEST0123456', upiId: 'test@example' }
const buildEditableItineraryPdf = (draft, hotels) => buildPdf(draft, hotels, undefined, testPayment)
async function capturePdfText(draft, hotels) {
  const { jsPDF } = await import('jspdf')
  const texts = []
  const event = ['initialized', function () {
    const original = this.text
    this.text = function (...args) {
      texts.push({ page: this.getCurrentPageInfo().pageNumber, value: Array.isArray(args[0]) ? args[0].join(' ') : args[0], x: args[1], y: args[2] })
      return original.apply(this, args)
    }
  }]
  jsPDF.API.events.push(event)
  try {
    const pdf = await buildEditableItineraryPdf(draft, hotels)
    return { pdf, texts, textOnPage: page => texts.filter(entry => entry.page === page).map(entry => entry.value).join(' ') }
  } finally { jsPDF.API.events.splice(jsPDF.API.events.indexOf(event), 1) }
}

const hotel = (id, location, category, propertyType = 'Hotel') => ({
  id, kind: 'hotel', registeredHotelId: 'AVELOF_HTL_10001SRG', location, category, propertyType,
  name: `${location} ${category}`, price: 2500, facilities: ['Wi-Fi'], gallery: ['/images/destinations/kashmir-room-inspiration-01.jpg'],
  image: '/images/destinations/kashmir-room-inspiration-01.jpg',
})
const hotels = [
  hotel('10000000-0000-4000-8000-000000000001', 'Sonamarg', 'Premium'),
  hotel('10000000-0000-4000-8000-000000000002', 'Sonamarg', 'Deluxe'),
  hotel('10000000-0000-4000-8000-000000000003', 'Srinagar', 'Luxury Houseboat', 'Houseboat'),
  hotel('10000000-0000-4000-8000-000000000004', 'Srinagar', 'Premium Houseboat', 'Houseboat'),
  hotel('10000000-0000-4000-8000-000000000005', 'Srinagar', 'Deluxe Houseboat', 'Houseboat'),
]
const fresh = (tier = 'premium') => ({ ...createItineraryDraft(tier), guestName: 'Aisha Khan', roomsPerNight: 1, roomTypes: ['Double'], roomExtraBeds: [false] })

test('selected itinerary hotels can span categories while remaining in the same stay', () => {
  const candidates = [
    hotel('10000000-0000-4000-8000-000000000021', 'Pahalgam', 'Comfort - 2-star'),
    hotel('10000000-0000-4000-8000-000000000022', 'Pahalgam', 'Classic - 3-star'),
    hotel('10000000-0000-4000-8000-000000000023', 'Pahalgam', 'Luxury - 5-star'),
    hotel('10000000-0000-4000-8000-000000000024', 'Srinagar', 'Luxury - 5-star'),
  ]
  const draft = fresh('classic')
  const grouped = groupedStayHotels(draft, candidates, 'Pahalgam')
  assert.deepEqual(grouped.matching.map(candidate => candidate.id), [candidates[1].id])
  assert.deepEqual(grouped.above.map(candidate => candidate.id), [candidates[2].id])
  assert.deepEqual(grouped.below.map(candidate => candidate.id), [candidates[0].id])
  draft.hotelChoices.Pahalgam = candidates.map(candidate => candidate.id)
  assert.deepEqual(selectedStayHotels(draft, candidates, 'Pahalgam').map(candidate => candidate.id), candidates.slice(0, 3).map(candidate => candidate.id))
  draft.hotelChoices.Pahalgam = candidates.slice(0, 3).map(candidate => candidate.id)
  assert.deepEqual(selectedStayHotels(itineraryDraftSchema.parse(JSON.parse(JSON.stringify(draft))), candidates, 'Pahalgam').map(candidate => candidate.id), candidates.slice(0, 3).map(candidate => candidate.id))
  const invalidHouseboat = hotel('10000000-0000-4000-8000-000000000025', 'Pahalgam', 'Premium Houseboat', 'Houseboat')
  draft.hotelChoices['Pahalgam (Houseboat)'] = [invalidHouseboat.id]
  assert.deepEqual(selectedStayHotels(draft, [invalidHouseboat], 'Pahalgam', 'Houseboat'), [])
})

test('houseboat filters include higher and lower categories without duplicates', () => {
  const grouped = groupedStayHotels(fresh('classic'), hotels, 'Srinagar', 'Houseboat')
  assert.deepEqual(grouped.matching.map(candidate => candidate.category), ['Premium Houseboat'])
  assert.deepEqual(grouped.above.map(candidate => candidate.category), ['Luxury Houseboat'])
  assert.deepEqual(grouped.below.map(candidate => candidate.category), ['Deluxe Houseboat'])
  assert.deepEqual(groupedStayHotels(fresh('classic'), hotels, 'Pahalgam', 'Houseboat'), { matching: [], above: [], below: [] })
})

test('itinerary PDF includes selected hotels from above and below the package category', async () => {
  const nativeFetch = globalThis.fetch
  globalThis.fetch = async path => new Response(await readFile(new URL(`../public${path}`, import.meta.url)))
  try {
    const candidates = [
      hotel('10000000-0000-4000-8000-000000000021', 'Pahalgam', 'Comfort - 2-star'),
      hotel('10000000-0000-4000-8000-000000000022', 'Pahalgam', 'Classic - 3-star'),
      hotel('10000000-0000-4000-8000-000000000023', 'Pahalgam', 'Luxury - 5-star'),
    ]
    const draft = updateDayPlan(resizeItinerary(fresh('classic'), 3), 1, { destination: 'Pahalgam', overnight: 'Pahalgam' })
    draft.hotelChoices.Pahalgam = candidates.map(candidate => candidate.id)
    const pdf = await buildEditableItineraryPdf(draft, candidates)
    const output = pdf.internal.pages.slice(1).map(page => page.join('\n')).join('\n')
    for (const candidate of candidates) assert.ok(output.includes(candidate.name), candidate.name)
  } finally { globalThis.fetch = nativeFetch }
})

test('stay categories override only their location without clearing selected hotels', () => {
  const candidates = [
    hotel('10000000-0000-4000-8000-000000000011', 'Srinagar', 'Classic - 3-star'),
    hotel('10000000-0000-4000-8000-000000000012', 'Pahalgam', 'Classic - 3-star'),
    hotel('10000000-0000-4000-8000-000000000013', 'Pahalgam', 'Premium - 3-star'),
    hotel('10000000-0000-4000-8000-000000000014', 'Pahalgam', 'Comfort - 2-star'),
  ]
  let draft = fresh('classic')
  draft.hotelChoices.Pahalgam = [candidates[1].id]
  draft.hotelChoices.Srinagar = [candidates[0].id]
  assert.deepEqual(eligibleStayHotels(draft, candidates, 'Pahalgam').map(h => h.id), [candidates[1].id])
  draft = changeStayHotelTier(draft, 'Pahalgam', 'premium')
  assert.equal(draft.tier, 'classic')
  assert.deepEqual(draft.hotelChoices.Pahalgam, [candidates[1].id])
  assert.deepEqual(selectedStayHotels(draft, candidates, 'Srinagar').map(h => h.id), [candidates[0].id])
  assert.deepEqual(eligibleStayHotels(draft, candidates, 'Pahalgam').map(h => h.id), [candidates[2].id])
  assert.equal(stayDisplayName(draft, 'Pahalgam'), 'Premium hotel')
  assert.equal(stayDisplayName(draft, 'Srinagar'), 'Classic hotel')
  draft.hotelChoices.Pahalgam = [candidates[2].id]
  const restored = itineraryDraftSchema.parse(JSON.parse(JSON.stringify(draft)))
  assert.deepEqual(selectedStayHotels(restored, candidates, 'Pahalgam').map(h => h.id), [candidates[2].id])
  assert.equal(itineraryDraftSchema.safeParse({ ...draft, hotelTiers: { Pahalgam: 'invalid' } }).success, false)
  draft = changeStayHotelTier(draft, 'Pahalgam', 'deluxe')
  assert.deepEqual(eligibleStayHotels(draft, candidates, 'Pahalgam').map(h => h.id), [candidates[3].id])
  draft = changeStayHotelTier(draft, 'Pahalgam')
  assert.deepEqual(eligibleStayHotels(draft, candidates, 'Pahalgam').map(h => h.id), [candidates[1].id])
  assert.equal(stayDisplayName(draft, 'Pahalgam'), 'Classic hotel')
  const houseboatDraft = changeStayHotelTier(draft, 'Srinagar (Houseboat)', 'luxury')
  assert.equal(stayDisplayName(houseboatDraft, 'Srinagar', 'Houseboat'), 'Luxury houseboat')
  assert.equal(stayDisplayName(houseboatDraft, 'Srinagar'), 'Classic hotel')
  assert.equal(eligibleStayHotels(houseboatDraft, hotels, 'Srinagar', 'Houseboat')[0].category, 'Luxury Houseboat')
})

test('PDF shows upgraded stay categories and photographs without changing the package default', async () => {
  const nativeFetch = globalThis.fetch
  globalThis.fetch = async path => new Response(await readFile(new URL(`../public${path}`, import.meta.url)))
  try {
    let draft = updateDayPlan(resizeItinerary(fresh('classic'), 3), 1, { destination: 'Pahalgam', overnight: 'Pahalgam' })
    draft = changeStayHotelTier(draft, 'Pahalgam', 'premium')
    const upgraded = hotel('10000000-0000-4000-8000-000000000013', 'Pahalgam', 'Premium - 3-star')
    draft.hotelChoices.Pahalgam = [upgraded.id]
    const pdf = await buildEditableItineraryPdf(draft, [upgraded])
    const output = pdf.internal.pages.slice(1).map(page => page.join('\n')).join('\n')
    assert.ok(output.includes('DEFAULT HOTEL CATEGORY'))
    assert.ok(output.includes('Premium hotel'))
    assert.ok(output.includes('Classic hotel'))
    assert.ok(output.includes(upgraded.name))
    assert.ok(!output.toLowerCase().includes('similar'), 'PDF does not suggest substitute hotels')
    assert.ok(Object.values(pdf.internal.collections.addImage_images).some(image => image.alias === upgraded.image))
    assert.equal(draft.tier, 'classic')
  } finally { globalThis.fetch = nativeFetch }
})

test('hotel pages use exact stay names and one availability line', async () => {
  const nativeFetch = globalThis.fetch
  globalThis.fetch = async path => new Response(await readFile(new URL(`../public${path}`, import.meta.url)))
  try {
    const draft = resizeItinerary(fresh(), 6)
    for (const stay of itineraryStays(draft)) {
      draft.hotelNames[stay.key] = { useCategory: false, name: `${stay.location} Exact Hotel` }
    }
    const { pdf } = await capturePdfText(draft, [])
    const pages = pdf.internal.pages.slice(1).map(page => page.join('\n'))
    const hotelPages = pages.filter(page => page.includes('YOUR HOTEL STAYS'))
    assert.ok(hotelPages.length)
    assert.ok(hotelPages.every(page => page.includes('Exact hotel stays.')))
    assert.ok(hotelPages.every(page => page.includes('Based on availability, one of these exact hotels will be confirmed for each stay.')))
    assert.ok(hotelPages.every(page => !page.includes('Final hotels will be confirmed at booking.')))
    assert.ok(hotelPages.every(page => !page.toLowerCase().includes('similar')))
    for (const stay of itineraryStays(draft)) assert.ok(hotelPages.some(page => page.includes(`${stay.location} Exact Hotel`)))
  } finally { globalThis.fetch = nativeFetch }
})

test('pricing page shows the package price, then only union cab and chain vehicle prices with their own total', async () => {
  const nativeFetch = globalThis.fetch
  globalThis.fetch = async path => new Response(await readFile(new URL(`../public${path}`, import.meta.url)))
  const draft = {
    ...fresh(), travellers: 11, numAdults: 8, numChildren: 3, pricePerAdult: 4000, pricePerChild: 2000,
    packageItems: fresh().packageItems.map(item => item.id === 'pahalgam-union'
      ? { ...item, included: true, pricePerUnit: 2700, quantity: 2 } : item),
  }
  const pricing = getPackagePricing(draft)
  assert.ok(getActivityLabels(draft).some(activity => activity.includes('Pahalgam union cabs') && activity.endsWith('(Qty 2)')))
  assert.equal(pricing.baseTotal, 38000)
  assert.equal(pricing.totalWithActivities, 43200)
  assert.equal(pricing.adultWithActivities, 4487.5)
  assert.equal(pricing.childWithActivities, 2433.3333333333335)
  const childrenOnly = getPackagePricing({ ...draft, travellers: 3, numAdults: 0 })
  assert.equal(childrenOnly.childWithActivities, 3733.333333333333)
  assert.equal(childrenOnly.totalWithActivities, 11200)
  try {
    const { pdf, textOnPage } = await capturePdfText(draft, [])
    const pages = pdf.internal.pages.slice(1).map(page => page.join('\n'))
    const pricing = pages.find(page => page.includes('Your payment breakdown.'))
    assert.ok(pricing)
    const pricingText = textOnPage(pages.indexOf(pricing) + 1).replace(/\s+/g, ' ')
    assert.ok(pricingText.indexOf('WITHOUT UNION CABS & CHAIN VEHICLES') < pricingText.indexOf('UNION CABS PRICE'), 'base package appears before the union cab price')
    for (const value of ['Pahalgam union cabs', 'UNION CABS PRICE', 'TOTAL PRICE', 'PRICE PER PERSON', 'WITHOUT UNION CABS & CHAIN VEHICLES', 'WITH UNION CABS',
      'Pahalgam union cabs: Aru, Betaab & Chandanwari (2 vehicles)', '₹ 5,200', '₹ 4,000 per adult', '₹ 2,000 per child', '₹ 38,000', '₹ 4,488 per adult', '₹ 2,433 per child', '₹ 43,200',
      'Price may vary depending on the vehicle chosen.', 'TOTAL PACKAGE PRICE']) {
      assert.ok(pricingText.includes(value), value)
    }
    for (const value of ['Hotel stays', 'Breakfast & dinner', 'One-hour Shikara ride']) {
      assert.equal(pricingText.split(value).length - 1, 1, `${value} appears only in the package tile`)
    }
    assert.equal(pricingText.split('Above-mentioned activities').length - 1, 0)
    assert.equal(pricingText.split('Pahalgam union cabs').length - 1, 1)
    assert.ok(pricingText.includes('Unused union cabs or chain vehicles? You don\'t pay.'))
    assert.ok(!pricingText.includes('₹ 2,600'), 'individual union cab prices are not listed')
    assert.ok(!pricingText.includes('₹ 2,700'))
    assert.ok(!pricingText.includes('₹ 488'), 'union cab tile has no per-person split')
    assert.ok(!pricingText.includes('INR'))
    assert.ok(!pricingText.includes('per person'))
    const adultsOnly = await capturePdfText({ ...draft, travellers: 8, numChildren: 0 }, [])
    const adultPageNumber = adultsOnly.pdf.internal.pages.findIndex(page => page?.join('\n').includes('Your payment breakdown.'))
    const adultPage = adultsOnly.textOnPage(adultPageNumber)
    assert.ok(!adultPage.includes('per child'))
    for (const value of ['₹ 32,000', '₹ 5,200', '₹ 4,000 per person', '₹ 4,650 per person', '₹ 37,200']) assert.ok(adultPage.includes(value), value)
    const noActivities = await buildEditableItineraryPdf({
      ...draft, packageItems: draft.packageItems.map(item => ({ ...item, included: item.pricePerUnit ? false : item.included })),
    }, [])
    const noActivityPage = noActivities.internal.pages.slice(1).find(page => page.join('\n').includes('Your payment breakdown.')).join('\n')
    assert.ok(noActivityPage.includes('WITHOUT UNION CABS & CHAIN VEHICLES'))
    assert.ok(!noActivityPage.includes('UNION CABS PRICE'))
    const changed = await buildEditableItineraryPdf({
      ...draft,
      packageItems: draft.packageItems.map(item =>
        ['accommodation', 'dinner', 'shikara', 'pickup-drop'].includes(item.id)
          ? { ...item, included: false }
          : item.id === 'breakfast' ? { ...item, label: 'Breakfast at the lodge' } : item),
    }, [])
    const changedPages = changed.internal.pages.slice(1).map(page => page.join('\n')).filter(page => page.includes('Your payment breakdown.'))
    const changedText = changedPages.join('\n').replace(/\\([()])/g, '$1').replace(/T\*/g, ' ').replace(/\s+/g, ' ')
    assert.ok(changedText.includes('Breakfast at the lodge'))
    for (const excluded of ['Hotel stays', 'Breakfast & dinner', 'One-hour Shikara ride', 'Private cab for sightseeing, pickup & drop']) {
      assert.ok(!changedText.includes(excluded), `${excluded} is not falsely included`)
    }
    assert.ok(changedText.includes('Private vehicle throughout the trip'))
    assert.ok(changedText.includes('Transfers') && changedText.includes('itinerary'))
  } finally { globalThis.fetch = nativeFetch }
})

test('pricing tile services stay between individual prices and the total box', async () => {
  const { jsPDF } = await import('jspdf')
  const operations = []
  const record = function () {
    for (const method of ['text', 'line', 'circle', 'rect', 'roundedRect']) {
      const original = this[method]
      this[method] = function (...args) {
        operations.push({ page: this.getCurrentPageInfo().pageNumber, method, args })
        return original.apply(this, args)
      }
    }
  }
  const event = ['initialized', record]
  const nativeFetch = globalThis.fetch
  jsPDF.API.events.push(event)
  globalThis.fetch = async path => new Response(await readFile(new URL(`../public${path}`, import.meta.url)))
  try {
    const draft = { ...fresh(), pricePerAdult: 4000, packageItems: fresh().packageItems.map(item =>
      item.id === 'pahalgam-union' ? { ...item, included: true } : item) }
    const pdf = await buildEditableItineraryPdf(draft, [])
    const page = pdf.internal.pages.findIndex(content => content?.join('\n').includes('UNION CABS PRICE'))
    const texts = operations.filter(entry => entry.page === page && entry.method === 'text')
    const textLines = value => Array.isArray(value) ? value : [value]
    const service = texts.filter(entry => textLines(entry.args[0]).join(' ').includes('Hotel stays'))
    assert.equal(service.length, 1)
    for (const entry of service) {
      assert.equal(entry.args[1], 26)
      assert.ok(texts.some(({ args }) => textLines(args[0]).some(line => line.startsWith('PRICE PER PERSON')) && args[1] === 126 && Math.abs(args[2] - entry.args[2]) < 12))
    }
    assert.ok(texts.some(({ args }) => textLines(args[0]).some(line => line.includes('Pahalgam union cabs')) && args[1] === 26))
    assert.ok(texts.some(({ args }) => textLines(args[0]).some(line => line.includes('Unused union cabs or chain vehicles?')) && args[1] > 60))
    const serviceRows = texts.filter(({ args }) => args[1] === 26)
    for (let index = 1; index < serviceRows.length; index++) {
      const previous = serviceRows[index - 1]
      assert.ok(serviceRows[index].args[2] - previous.args[2] >= textLines(previous.args[0]).length * 11 * 0.45864 + 2.99, 'service rows have extra spacing')
    }
    for (const entry of serviceRows) {
      const index = operations.indexOf(entry)
      const previousText = operations.findLastIndex((operation, position) => position < index && operation.method === 'text')
      const icon = operations.slice(previousText + 1, index).filter(operation =>
        operation.page === page && operation.method !== 'text' && operation.args[0] >= 19 && operation.args[0] < 25)
      assert.ok(icon.length, `icon appears before ${textLines(entry.args[0]).join(' ')}`)
      assert.ok(icon.every(operation => operation.args[1] >= entry.args[2] - 4 && operation.args[1] <= entry.args[2] + 1), 'icon aligns with first text line')
      if (textLines(entry.args[0]).join(' ').includes('Shikara')) {
        const hull = icon.find(operation => operation.method === 'line' && Math.abs(operation.args[0] - 20.36) < 0.01)
        assert.ok(hull, 'Shikara hull is drawn')
        const hullCenter = hull.args[1] + (3.4 - 2.8) * 4.5 / 5
        assert.ok(Math.abs(hullCenter - (entry.args[2] - 11 * 0.3528 * 0.72 / 2)) < 0.01, 'Shikara hull aligns with the text center')
      }
    }
    const paymentPage = pdf.internal.pages.findIndex(content => content?.join('\n').includes('A personal touch.'))
    for (const [label, method, iconX, baselineOffset] of [
      ['ACCOUNT HOLDER', 'circle', 94.5, 2.6], ['UPI ID', 'roundedRect', 92, 4.1],
      ['Account holder', 'circle', 24.5, 2.6], ['Account number', 'roundedRect', 22, 4.1],
      ['BANK TRANSFER', 'line', 22.6, -1.1], ['IFSC code', 'line', 22.6, -1.1],
    ]) {
      const labelEntry = operations.find(entry => entry.page === paymentPage && entry.method === 'text' && textLines(entry.args[0]).includes(label))
      assert.ok(labelEntry, label)
      assert.ok(operations.some(entry => entry.page === paymentPage && entry.method === method
        && Math.abs(entry.args[0] - iconX) < 0.01 && Math.abs(entry.args[1] - (labelEntry.args[2] - baselineOffset)) < 0.01), `${label} icon aligns with text`)
    }
  } finally {
    globalThis.fetch = nativeFetch
    jsPDF.API.events.splice(jsPDF.API.events.indexOf(event), 1)
  }
})

test('every page aligns footer contact icons with their labels', async () => {
  const { jsPDF } = await import('jspdf')
  const operations = []
  const record = function () {
    for (const method of ['text', 'circle', 'roundedRect', 'lines']) {
      const original = this[method]
      this[method] = function (...args) {
        operations.push({ page: this.getCurrentPageInfo().pageNumber, method, args })
        return original.apply(this, args)
      }
    }
  }
  const event = ['initialized', record]
  const nativeFetch = globalThis.fetch
  jsPDF.API.events.push(event)
  globalThis.fetch = async path => new Response(await readFile(new URL(`../public${path}`, import.meta.url)))
  try {
    const pdf = await buildEditableItineraryPdf(fresh(), [])
    for (let page = 1; page <= pdf.getNumberOfPages(); page++) {
      const entries = operations.filter(entry => entry.page === page)
      for (const label of [itineraryContact.phone, 'info@avelof.in', 'avelof.in', '@avelof.in']) {
        assert.ok(entries.some(({ method, args }) => method === 'text' && args[0][0] === label && args[2] === 286), `${label} on page ${page}`)
      }
      const hasShape = (method, x, centerY) => entries.some(entry =>
        entry.method === method && Math.abs(entry.args[0] - x) < 0.01 && Math.abs(entry.args[1] - centerY) < 0.01)
      assert.ok(hasShape('circle', 119.5, 284.9), `website icon on page ${page}`)
      assert.ok(hasShape('roundedRect', 157, 282.4), `instagram icon on page ${page}`)
      assert.ok(hasShape('roundedRect', 64, 282.9), `email icon on page ${page}`)
      assert.ok(entries.some(({ method, args }) => method === 'lines' && args[1] === 14 && Math.abs(args[2] - 282.2) < 0.01), `phone icon on page ${page}`)
    }
  } finally {
    globalThis.fetch = nativeFetch
    jsPDF.API.events.splice(jsPDF.API.events.indexOf(event), 1)
  }
})

test('combined day-trip destinations use correct names and return to the current overnight base', () => {
  const cases = [
    ['Peer Ki Gali & Aharbal Waterfall', 'Srinagar'],
    ['Kokernag, Achabal & Verinag', 'Pahalgam'],
  ]
  for (const [name, start] of cases) {
    const day = destinationDay(name, 1)
    assert.equal(day.destination, name)
    assert.equal(suggestedOvernightForDestination(name, start), start)
    assert.ok(day.detail.length > 0)
    assert.equal(day.bullets.length, 3)
  }
  assert.equal(destinationDay('Kokernag & Achal', 1).destination, 'Kokernag, Achabal & Verinag')
})

test('Daksum can be selected as an overnight with southern Kashmir route stops and a custom hotel name', () => {
  assert.ok(itineraryBuilderDestinations.some((place) => place.id === 'daksum'))
  assert.equal(destinationByName('Daksum Valley')?.name, 'Daksum')
  const day = destinationDay('Daksum', 1)
  assert.equal(day.destination, 'Daksum')
  assert.deepEqual(day.bullets, ['Kokernag Spring and Garden', 'Achabal Mughal Garden', 'Daksum valley and Bringhi River scenery'])
  assert.equal(suggestedOvernightForDestination('Daksum', 'Srinagar'), 'Daksum')

  let draft = resizeItinerary(fresh(), 3)
  draft = updateDayPlan(draft, 1, { destination: 'Daksum', overnight: 'Daksum' })
  assert.ok(itineraryStays(draft).some((stay) => stay.location === 'Daksum' && stay.nights === 1))
  draft.hotelNames.Daksum = { useCategory: false, name: 'My Daksum Hotel' }
  assert.equal(stayDisplayName(draft, 'Daksum'), 'My Daksum Hotel')
})

test('90-minute Shikara duration appears in inclusions and PDF without changing package price', async () => {
  const nativeFetch = globalThis.fetch
  globalThis.fetch = async path => new Response(await readFile(new URL(`../public${path}`, import.meta.url)))
  try {
    const draft = {
      ...fresh(),
      packageItems: fresh().packageItems.map(item => item.id === 'shikara'
        ? { ...item, durationMinutes: 90, label: shikaraDurationLabel(90) }
        : item),
    }
    assert.equal(shikaraDurationLabel(90), '90-minute Shikara ride')
    assert.ok(itineraryPackageDetails(draft).inclusions.includes(shikaraDurationLabel(90)))
    assert.equal(getPackagePricing(draft).baseTotal, getPackagePricing(fresh()).baseTotal)
    const { pdf, textOnPage } = await capturePdfText(draft, [])
    const pages = pdf.internal.pages.slice(1).map(page => page.join('\n'))
    const checklistPage = pages.findIndex(page => page.includes('Clearly included. Clearly extra.')) + 1
    const paymentPage = pages.findIndex(page => page.includes('Your payment breakdown.')) + 1
    assert.ok(textOnPage(checklistPage).includes(shikaraDurationLabel(90)))
    assert.ok(textOnPage(paymentPage).includes(shikaraDurationLabel(90)))
  } finally { globalThis.fetch = nativeFetch }
})

test('builder starts fresh for every tier with no guest, preset route, package price or template', () => {
  for (const tier of ['premium', 'deluxe', 'luxury']) {
    const draft = createItineraryDraft(tier)
    assert.equal(draft.guestName, '')
    assert.equal(itineraryDraftSchema.safeParse(draft).success, false, 'guest name required')
    assert.equal(draft.pricePerPerson, 0)
    assert.equal(draft.days.length, 2)
    assert.equal(itineraryStays(draft).reduce((sum, stay) => sum + stay.nights, 0), 1)
    assert.equal(draft.days.at(-1).overnight, '')
  }
  for (const count of [2, 6, 11, 12, 15]) {
    const resized = resizeItinerary(fresh(), count)
    assert.ok(itineraryDraftSchema.safeParse(resized).success)
    assert.equal(resized.days.length, count)
    assert.equal(itineraryStays(resized).reduce((sum, stay) => sum + stay.nights, 0), count - 1)
    assert.equal(resized.days.at(-1).overnight, '')
  }
})

test('destinations refresh real photos/highlights and overnight hotels match tier and place', () => {
  let draft = resizeItinerary(fresh(), 9)
  assert.equal(draft.days.length, 9)
  assert.equal(itineraryStays(draft).reduce((sum, stay) => sum + stay.nights, 0), 8)
  const sonamarg = destinationDay('Sonamarg', 1)
  assert.ok(sonamarg.image.includes('snowy-peaks'))
  assert.ok(sonamarg.bullets.includes('Sind River'))
  draft.days[1] = sonamarg
  assert.equal(itineraryStays(draft).find(stay => stay.location === 'Sonamarg').nights, 1)
  assert.deepEqual(eligibleStayHotels(draft, hotels, 'Sonamarg').map(h => h.category), ['Premium'])
  draft.tier = 'deluxe'
  assert.deepEqual(eligibleStayHotels(draft, hotels, 'Sonamarg').map(h => h.category), ['Deluxe'])
  assert.deepEqual(eligibleStayHotels(draft, hotels, 'Gulmarg'), [])
  draft.hotelChoices.Sonamarg = []
  assert.deepEqual(selectedStayHotels(draft, hotels, 'Sonamarg'), [])
  draft = resizeItinerary(draft, 3)
  assert.equal(draft.days.length, 3)
  assert.equal(draft.days.at(-1).overnight, '')
  assert.equal(itineraryStays(draft).reduce((sum, stay) => sum + stay.nights, 0), 2)
})

test('draft validation rejects untrusted photo URLs, invalid nights, totals and oversized days', () => {
  const draft = fresh()
  for (const photo of ['https://evil.test/image.jpg', '/images/../private.jpg', 'data:image/png;base64,abc']) {
    const next = structuredClone(draft)
    next.days[0].image = photo
    assert.equal(itineraryDraftSchema.safeParse(next).success, false)
  }
  assert.equal(itineraryDraftSchema.safeParse({ ...draft, travellers: 0 }).success, false)
  for (const roomsPerNight of [null, 0, 1.5, 101]) assert.equal(itineraryDraftSchema.safeParse({ ...draft, roomsPerNight }).success, false)
  assert.equal(itineraryDraftSchema.safeParse({ ...draft, roomExtraBeds: [] }).success, false, 'each room needs an extra-bed selection')
  assert.equal(itineraryDraftSchema.safeParse({ ...draft, roomExtraBeds: [true, false] }).success, false)
  assert.equal(itineraryDraftSchema.safeParse({ ...draft, roomTypes: [] }).success, false, 'each room needs a room type')
  assert.equal(itineraryDraftSchema.safeParse({ ...draft, roomTypes: ['Suite'] }).success, false)
  assert.equal(itineraryDraftSchema.safeParse({ ...draft, roomTypes: ['Triple'], roomExtraBeds: [true] }).success, false, 'extra beds are only for Double rooms')
  assert.equal(itineraryDraftSchema.safeParse({ ...draft, roomTypes: ['Family'] }).success, true)
  const { roomTypes: _omitted, ...legacy } = { ...draft, roomExtraBeds: [true] }
  assert.deepEqual(itineraryDraftSchema.parse(legacy).roomTypes, ['Double'], 'older drafts default to Double rooms')
  const excluded = { ...draft, roomsPerNight: null, roomTypes: [], roomExtraBeds: [], packageItems: draft.packageItems.map(item => item.id === 'accommodation' ? { ...item, included: false } : item) }
  assert.equal(itineraryDraftSchema.safeParse(excluded).success, true, 'rooms are optional when accommodation is excluded')
  assert.equal(itineraryDraftSchema.safeParse({ ...draft, pricePerPerson: -1 }).success, false)
  assert.throws(() => resizeItinerary(draft, 16))
  assert.equal(itineraryDraftSchema.safeParse({ ...draft, days: Array.from({ length: 16 }, () => draft.days[0]) }).success, false)
  draft.days[0].overnight = ''
  assert.equal(itineraryDraftSchema.safeParse(draft).success, false)
})

test('arrival includes Katra while departure remains Srinagar or Jammu; houseboats are Srinagar only', () => {
  const draft = fresh()
  for (const start of ['Jammu', 'Srinagar', 'Katra']) for (const finish of ['Jammu', 'Srinagar']) {
    draft.arrivalLocation = start
    draft.days = [arrivalDay(start), destinationDay(finish, 1, true)]
    assert.ok(itineraryDraftSchema.safeParse(draft).success)
    assert.equal(draft.days[0].destination, start)
    assert.equal(draft.days[1].destination, finish)
  }
  draft.days[0] = destinationDay('Pahalgam', 0)
  assert.equal(itineraryDraftSchema.safeParse(draft).success, false)
  draft.arrivalSightseeing = true
  assert.ok(itineraryDraftSchema.safeParse(draft).success, 'first day can visit Pahalgam after arrival')
  draft.days[0] = destinationDay('Srinagar', 0)
  draft.days[0].overnightType = 'Houseboat'
  assert.ok(itineraryDraftSchema.safeParse(draft).success)
  for (const tier of ['deluxe', 'premium', 'luxury']) {
    draft.tier = tier
    const candidates = eligibleStayHotels(draft, hotels, 'Srinagar', 'Houseboat')
    assert.equal(candidates.length, 1)
    assert.equal(candidates[0].category.toLowerCase(), `${tier} houseboat`)
    assert.deepEqual(eligibleStayHotels(draft, hotels, 'Sonamarg', 'Houseboat'), [])
  }
  draft.days[0].overnight = 'Sonamarg'
  assert.equal(itineraryDraftSchema.safeParse(draft).success, false)
  assert.equal(itineraryPdfFilename(' Aisha Khan '), 'AVELOF-Aisha-Khan-Itinerary.pdf')
  assert.equal(itineraryPdfFilename('../Aisha / Khan'), 'AVELOF-Aisha-Khan-Itinerary.pdf')
})

test('Day 1 arrival and onward visits use destination photos and highlights, not pickup attractions', () => {
  for (const start of ['Jammu', 'Srinagar', 'Katra']) {
    let draft = changeArrivalPlan(fresh(), start)
    assert.ok(itineraryDraftSchema.safeParse(draft).success)
    assert.equal(draft.days[0].destination, start)
    assert.equal(draft.days[0].bullets.includes('Dal Lake'), false, 'transfer-only arrival has no sightseeing')
    draft = changeArrivalPlan(draft, start, 'Sonamarg')
    assert.ok(itineraryDraftSchema.safeParse(draft).success)
    assert.equal(draft.arrivalLocation, start)
    assert.equal(draft.days[0].destination, 'Sonamarg')
    assert.equal(draft.days[0].overnight, 'Sonamarg')
    assert.equal(draft.days[0].title, `${start} to Sonamarg`)
    assert.ok(draft.days[0].bullets.includes('Sind River'))
    assert.equal(draft.days[0].bullets.includes('Dal Lake'), false)
    assert.equal(draft.days[0].image, destinationDay('Sonamarg', 0).image)
    draft = changeArrivalPlan(draft, start, 'Srinagar')
    assert.ok(draft.days[0].bullets.includes('Dal Lake'), 'returning to Srinagar refreshes its own attractions')
    assert.equal(draft.days[0].bullets.includes('Sind River'), false)
  }
})

test('Katra supports Jammu arrivals, pilgrimage leisure, overnight stays and onward travel', async () => {
  let draft = resizeItinerary(fresh(), 4)
  draft = changeArrivalPlan(draft, 'Jammu', 'Katra')
  assert.equal(draft.days[0].title, 'Jammu to Katra')
  assert.match(draft.days[0].detail, /Mata Vaishno Devi/)
  assert.ok(draft.days[0].bullets.includes('Mata Vaishno Devi darshan'))
  assert.equal(draft.days[0].overnight, 'Katra')
  draft = updateDayPlan(draft, 1, { dayType: 'Leisure' })
  assert.equal(draft.days[1].overnight, 'Katra')
  assert.match(draft.days[1].detail, /Mata Vaishno Devi/)
  assert.equal(itineraryStays(draft).find(stay => stay.location === 'Katra').nights, 2)
  draft = updateDayPlan(draft, 2, { destination: 'Srinagar', overnight: 'Srinagar' })
  assert.equal(draft.days[2].title, 'Katra to Srinagar')
  assert.ok(itineraryDraftSchema.safeParse(draft).success)
  assert.equal(eligibleStayHotels(draft, [hotel('10000000-0000-4000-8000-000000000006', 'Katra', 'Premium')], 'Katra').length, 1)
  const nativeFetch = globalThis.fetch
  globalThis.fetch = async path => new Response(await readFile(new URL(`../public${path}`, import.meta.url)))
  try {
    const pdf = await buildEditableItineraryPdf(draft, [])
    const text = pdf.internal.pages.slice(1).flatMap(page => [...page.join('\n').matchAll(/\((.*?)\) Tj/g)].map(match => match[1])).join(' ')
    for (const expected of ['Jammu to Katra', '45-50 km', 'Mata Vaishno Devi', 'Katra to Srinagar', 'distance and driving time to be confirmed', 'KATRA / 2 NIGHTS', 'ILLUSTRATIVE KASHMIR SCENERY']) assert.ok(text.includes(expected), expected)
  } finally { globalThis.fetch = nativeFetch }
  const katraStart = changeArrivalPlan(fresh(), 'Katra')
  assert.equal(katraStart.days[0].dayType, 'Leisure')
  assert.match(katraStart.days[0].detail, /Mata Vaishno Devi/)
  const onward = changeArrivalPlan(katraStart, 'Katra', 'Srinagar')
  assert.equal(onward.days[0].title, 'Katra to Srinagar')
  assert.ok(itineraryDraftSchema.safeParse(onward).success)
})

test('Patnitop can be an overnight stay and Shiv Khori returns to the starting stay', () => {
  for (const start of ['Jammu', 'Katra', 'Patnitop']) {
    let draft = resizeItinerary(fresh(), 4)
    if (start === 'Patnitop') draft = changeArrivalPlan(draft, 'Jammu', 'Patnitop')
    else draft = changeArrivalPlan(draft, start)
    draft = updateDayPlan(draft, 1, { destination: 'Shiv Khori', overnight: 'Shiv Khori' })
    assert.equal(draft.days[1].overnight, start)
    assert.deepEqual(overnightOptions(draft, 1), [start])
    assert.match(draft.days[1].title, new RegExp(`${start} to Shiv Khori - Return to ${start}`))
    assert.match(draft.days[1].detail, /Shiv Khori cave shrine/)
    assert.ok(itineraryDraftSchema.safeParse(draft).success)
    const invalid = structuredClone(draft)
    invalid.days[1].overnight = 'Shiv Khori'
    assert.equal(itineraryDraftSchema.safeParse(invalid).success, false)
    invalid.days[1].overnight = 'Srinagar'
    assert.equal(itineraryDraftSchema.safeParse(invalid).success, false)
    assert.equal(itineraryStays(draft).some(stay => stay.location === 'Shiv Khori'), false)
  }
})

test('travel estimates use known route data, handle returns and do not invent unsupported routes', () => {
  for (const [from, to] of [['Jammu', 'Patnitop'], ['Jammu', 'Katra'], ['Jammu', 'Shiv Khori'], ['Jammu', 'Srinagar'], ['Katra', 'Patnitop'], ['Katra', 'Shiv Khori'], ['Patnitop', 'Shiv Khori']]) {
    assert.ok(routeEstimate(from, to), `${from} to ${to}`)
    assert.deepEqual(routeEstimate(from, to), routeEstimate(to, from))
  }
  assert.deepEqual(routeEstimate('Srinagar', 'Sonamarg'), { distance: '80-85 km', time: '2-3 hours' })
  assert.deepEqual(routeEstimate('Pahalgam', 'Srinagar'), { distance: '90-100 km', time: '2.5-3.5 hours' })
  const legs = itineraryRouteLegs('Katra', 'Shiv Khori', 'Katra', 'Travel')
  assert.equal(legs.length, 2)
  assert.match(formatItineraryRouteLeg(legs[0]), /Katra to Shiv Khori: approx\..*km/)
  assert.match(formatItineraryRouteLeg(legs[1]), /Shiv Khori to Katra: approx\..*km/)
  assert.deepEqual(itineraryRouteLegs('Katra', 'Katra', 'Katra', 'Leisure'), [])
  assert.match(formatItineraryRouteLeg(itineraryRouteLegs('Gulmarg', 'Pahalgam', 'Pahalgam', 'Travel')[0]), /to be confirmed/)
})

test('vehicle dropdown choices match the website; package items partition once and meals follow separate checks', () => {
  const draft = fresh()
  for (const vehicle of rentalCars) {
    draft.transport = vehicle.name
    assert.ok(itineraryDraftSchema.safeParse(draft).success)
  }
  assert.equal(itineraryDraftSchema.safeParse({ ...draft, transport: 'Unlisted car' }).success, false)
  assert.equal(draft.packageItems[0].id, 'accommodation')
  assert.equal(itineraryPackageDetails(draft).mealPlan, 'Breakfast & dinner')
  for (const id of ['dinner', 'breakfast']) {
    draft.packageItems.find(item => item.id === id).included = false
    assert.ok(itineraryPackageDetails(draft).exclusions.includes(id === 'dinner' ? 'Dinner' : 'Breakfast'))
    assert.equal(itineraryPackageDetails(draft).inclusions.includes(id === 'dinner' ? 'Dinner' : 'Breakfast'), false)
    assert.equal(itineraryPackageDetails(draft).mealPlan, id === 'dinner' ? 'Breakfast only' : 'No meals included')
  }
  for (const item of draft.packageItems) {
    item.included = !item.included
    const details = itineraryPackageDetails(draft)
    assert.equal(details.inclusions.includes(item.label), item.included)
    assert.equal(details.exclusions.includes(item.label), !item.included)
    assert.equal(details.inclusions.length + details.exclusions.length, draft.packageItems.length)
  }
  draft.packageItems.forEach(item => { item.included = false })
  assert.ok(itineraryDraftSchema.safeParse(draft).success, 'all excluded is supported')
  assert.equal(itineraryPackageDetails(draft).inclusions.length, 0)
  draft.packageItems.forEach(item => { item.included = true })
  assert.equal(itineraryPackageDetails(draft).exclusions.length, 0)
  assert.equal(itineraryPackageDetails(draft).mealPlan, 'Breakfast, lunch & dinner')
})

test('Gondola counts all adults and children and legacy chain vehicles remain visible', () => {
  const draft = fresh()
  draft.travellers = 5
  draft.numAdults = 3
  draft.numChildren = 2
  draft.packageItems = draft.packageItems.map(item => item.id === 'gondola'
    ? { ...item, included: true, quantity: 1, childOptions: item.childOptions.map(option => ({ ...option, selected: option.id === 'gondola-phase1' })) }
    : item.id === 'chain-vehicle' ? { ...item, included: true, pricePerUnit: undefined, quantity: 2 } : item)
  assert.equal(getPackagePricing(draft).activityTotal, 5200)
  assert.equal(getPackagePricing({ ...draft, numAdults: undefined }).activityTotal, 5200)
})

test('union cabs and snowfall chain vehicles use their current per-vehicle rates', () => {
  const draft = fresh()
  const sonamargChain = draft.packageItems.find(item => item.id === 'sonamarg-chain')
  assert.equal(sonamargChain.label, 'Chain vehicles in Sonamarg during snowfall')
  const expectedRates = { 'pahalgam-union': 2600, 'zojila-union': 4000, 'chain-vehicle': 2600, 'sonamarg-chain': 2600 }
  for (const [id, pricePerUnit] of Object.entries(expectedRates)) {
    assert.equal(draft.packageItems.find(item => item.id === id).pricePerUnit, pricePerUnit)
  }
  sonamargChain.included = true
  sonamargChain.quantity = 2
  const zojilaUnion = draft.packageItems.find(item => item.id === 'zojila-union')
  zojilaUnion.included = true
  zojilaUnion.quantity = 2
  assert.equal(getPackagePricing(draft).activityTotal, 13200)

  const legacy = {
    ...draft,
    packageItems: draft.packageItems.map(item => ['pahalgam-union', 'zojila-union', 'chain-vehicle', 'sonamarg-chain'].includes(item.id)
      ? { ...item, pricePerUnit: 3000 }
      : item.id === 'sonamarg-chain' ? { ...item, label: 'Chain vehicles in Sonamarg' } : item),
  }
  const updated = synchronizeActivityGuests(legacy)
  for (const [id, pricePerUnit] of Object.entries(expectedRates)) {
    assert.equal(updated.packageItems.find(item => item.id === id).pricePerUnit, pricePerUnit)
  }
  assert.equal(updated.packageItems.find(item => item.id === 'chain-vehicle').label, 'Chain vehicles from Tangmarg to Gulmarg during snowfall')
  assert.equal(updated.packageItems.find(item => item.id === 'sonamarg-chain').label, 'Chain vehicles in Sonamarg during snowfall')
  const edited = { ...draft, packageItems: draft.packageItems.map(item => item.id === 'zojila-union' ? { ...item, customPricePerUnit: 3500 } : item) }
  assert.equal(synchronizeActivityGuests(edited).packageItems.find(item => item.id === 'zojila-union').pricePerUnit, 3500, 'edited rate is kept')
  assert.equal(getPackagePricing(edited).activityTotal, 12200)
})

test('itinerary cover keeps long guest and package names inside their sections', async () => {
  const { jsPDF } = await import('jspdf')
  const operations = []
  const event = ['initialized', function () {
    const original = this.text
    this.text = function (...args) {
      if (this.getCurrentPageInfo().pageNumber === 1) operations.push({ args, size: this.getFontSize() })
      return original.apply(this, args)
    }
  }]
  const nativeFetch = globalThis.fetch
  jsPDF.API.events.push(event)
  globalThis.fetch = async path => new Response(await readFile(new URL(`../public${path}`, import.meta.url)))
  try {
    const draft = { ...fresh(), guestName: 'Alexandra Elizabeth Catherine Montgomery-Williams', title: 'A Beautifully Planned Kashmir Journey for Family and Friends' }
    const pdf = await buildEditableItineraryPdf(draft, [])
    const guest = operations.find(({ args }) => [].concat(args[0]).join(' ') === draft.guestName)
    const title = operations.find(({ args }) => [].concat(args[0]).join(' ') === draft.title)
    assert.ok(guest && title)
    assert.ok(guest.args[2] <= 31 && [].concat(guest.args[0]).length === 1)
    assert.ok(title.args[2] + ([].concat(title.args[0]).length - 1) * title.size * 0.45864 < 135)
    const cover = pdf.internal.pages[1].join('\n')
    const trustPage = pdf.internal.pages.slice(1).map(page => page.join('\n')).find(page => page.includes('AVELOF PROMISES'))
    for (const value of ['YOUR JOURNEY AT A GLANCE', 'CLICK HERE TO CUSTOMIZE YOUR TRIP', '20% ADVANCE', '80% AFTER THE TRIP', 'START: Srinagar', 'Srinagar : END', '->']) assert.ok(cover.includes(value), value)
    for (const value of ['Why choose AVELOF?', 'No hidden charges', '24/7 support', 'Your safety first', 'Exact hotel names before you book']) assert.ok(trustPage?.includes(value), value)
    assert.ok(cover.includes('www.avelof.in'), 'cover displays the website address in the header')
    const links = pdf.getPageInfo(1).pageContext.annotations.filter(annotation => annotation.type === 'link').map(annotation => annotation.options.url)
    assert.ok(links.includes('https://www.avelof.in/#custom-trip'))
    assert.ok(links.includes('tel:+919149418161'))
    let routeDraft = changeArrivalPlan(resizeItinerary(fresh(), 4), 'Jammu', 'Srinagar')
    routeDraft = updateDayPlan(routeDraft, 1, { destination: 'Sonamarg', overnight: 'Srinagar' })
    const routePdf = await buildEditableItineraryPdf(routeDraft, [])
    const routeCover = routePdf.internal.pages[1].join('\n')
    assert.ok(routeCover.includes('START: Jammu  ->  Srinagar  ->  Sonamarg  ->  Srinagar : END'))
  } finally {
    jsPDF.API.events.splice(jsPDF.API.events.indexOf(event), 1)
    globalThis.fetch = nativeFetch
  }
})

test('PDF retains chain vehicles, auto-counted Gondola tickets, payment highlight and clickable hotel details', async () => {
  const nativeFetch = globalThis.fetch
  globalThis.fetch = async path => new Response(await readFile(new URL(`../public${path}`, import.meta.url)))
  try {
    const draft = resizeItinerary(fresh(), 5)
    draft.travellers = 5
    draft.numAdults = 3
    draft.numChildren = 2
    draft.days[1] = destinationDay('Sonamarg', 1)
    draft.hotelNames.Sonamarg = { useCategory: false, name: '' }
    draft.packageItems = draft.packageItems.map(item => item.id === 'pahalgam-union'
      ? { ...item, included: true, quantity: 1 }
      : item.id === 'chain-vehicle'
      ? { ...item, included: true, pricePerUnit: undefined, quantity: 2 }
      : item.id === 'gondola' ? { ...item, included: true, quantity: 1, childOptions: item.childOptions.map(option => ({ ...option, selected: option.id === 'gondola-phase1' })) } : item)
    const { pdf, texts, textOnPage } = await capturePdfText(draft, [{ ...hotels[0], category: 'Premium - 3-star' }])
    const pages = pdf.internal.pages.slice(1).map(page => page.join('\n'))
    assert.ok(pages[0].includes('20% ADVANCE') && pages[0].includes('80% AFTER THE TRIP'))
    const gondolaPage = pages.find(page => page.includes('GONDOLA AVAILABILITY'))
    assert.ok(gondolaPage)
    assert.ok(gondolaPage.includes('Included.') && gondolaPage.includes('Not included.'), 'availability stays with the package checklist')
    assert.ok(gondolaPage.includes('Gulmarg Gondola tickets'))
    const gondolaText = textOnPage(pages.indexOf(gondolaPage) + 1)
    assert.ok(gondolaText.includes('Tickets are subject to availability.'))
    assert.ok(gondolaText.includes('Per person: Phase 1 only ₹ 800; Phase 1 + Phase 2 ₹ 1,800.'))
    assert.ok(gondolaPage.includes('Would you like anything else included?'))
    const pricingPages = pages.filter(page => page.includes('Your payment breakdown.'))
    assert.equal(pricingPages.length, 1, 'prices and Gondola ticket details share one page')
    const pricingText = pricingPages.join('\n').replace(/\\([()])/g, '$1').replace(/\s+/g, ' ')
    for (const value of ['Pahalgam union cabs', 'Chain vehicles: Tangmarg']) assert.ok(pricingText.includes(value), value)
    const secondTile = pricingText.indexOf('UNION CABS & CHAIN VEHICLES PRICE')
    const gondolaRow = pricingText.indexOf('Gulmarg Gondola tickets (subject to availability) (Phase 1, Qty 5)')
    assert.ok(secondTile >= 0 && gondolaRow > secondTile, `Gondola phase and quantity appear below the payment tiles (tile=${secondTile}, gondola=${gondolaRow}): ${pricingText.slice(-1200)}`)
    assert.equal(pricingText.split('Gulmarg Gondola tickets (subject to availability) (Phase 1, Qty 5)').length - 1, 1)
    assert.ok(pricingPages.some(page => textOnPage(pages.indexOf(page) + 1).includes('Phase 1: ₹ 800 per person / Phase 1 + Phase 2: ₹ 1,800 per person')))
    assert.ok(pricingPages.some(page => textOnPage(pages.indexOf(page) + 1).includes('Selected ticket total: 5 x ₹ 800 = ₹ 4,000. Separate from package price.')))
    assert.ok(pricingPages.some(page => page.includes('Unused union cabs or chain vehicles? You don\'t pay.')))
    const images = Object.values(pdf.internal.collections.addImage_images)
    assert.ok(images.some(image => image.alias === hotels[0].image))
    assert.ok(images.some(image => image.alias === rentalCars[0].image))
    assert.ok(pages.findIndex(page => page.includes('YOUR SELECTED VEHICLE')) >= pages.findIndex(page => page.includes('YOUR HOTEL STAYS')))
    const urls = pages.flatMap((_, index) => pdf.getPageInfo(index + 1).pageContext.annotations.filter(item => item.type === 'link').map(item => item.options.url))
    assert.ok(urls.some(url => /\/hotels\//.test(url)), 'selected hotel links to its amenities page')
    assert.equal(urls.some(url => /\/car-rentals\//.test(url)), false, 'vehicle photos remain non-clickable')
    assert.ok(urls.includes('https://www.avelof.in'))
    const gondolaPageNumber = pages.findIndex(page => page.includes('GONDOLA AVAILABILITY')) + 1
    const gondolaPageUrls = pdf.getPageInfo(gondolaPageNumber).pageContext.annotations.filter(item => item.type === 'link').map(item => item.options.url)
    assert.ok(gondolaPageUrls.includes('https://etickets.jammukashmircablecar.com/Ticket/Login.aspx'))
    assert.ok(urls.includes('tel:+919149418161'))
    for (const [index] of pages.entries()) {
      const watermarkVisible = texts.some(entry => entry.page === index + 1 && entry.value === 'www.avelof.in' && entry.x === 105 && entry.y === 148.5)
      assert.equal(watermarkVisible, index > 0 && index < pages.length - 1, `watermark visibility on page ${index + 1}`)
    }
  } finally { globalThis.fetch = nativeFetch }
})

test('Gondola and all selected local transport extras fit their respective PDF sections', async () => {
  const nativeFetch = globalThis.fetch
  globalThis.fetch = async path => new Response(await readFile(new URL(`../public${path}`, import.meta.url)))
  try {
    const draft = fresh()
    draft.packageItems = draft.packageItems.map(item => ['pahalgam-union', 'zojila-union', 'chain-vehicle', 'sonamarg-chain', 'gondola'].includes(item.id)
      ? { ...item, included: true, childOptions: item.childOptions?.map(option => ({ ...option, selected: option.id === 'gondola-phase2' })) }
      : item)
    const { pdf, textOnPage } = await capturePdfText(draft, [])
    const pages = pdf.internal.pages.slice(1).map(page => page.join('\n'))
    const checklist = pages.find(page => page.includes('GONDOLA AVAILABILITY'))
    assert.ok(checklist?.includes('Included.') && checklist.includes('Not included.'))
    assert.ok(textOnPage(pages.indexOf(checklist) + 1).includes('Gulmarg Gondola tickets (subject to availability)'))
    const pricingPages = pages.filter(page => page.includes('Your payment breakdown.'))
    assert.equal(pricingPages.length, 1)
    const pricing = textOnPage(pages.indexOf(pricingPages[0]) + 1)
    assert.ok(pricing.includes('Gulmarg Gondola tickets (subject to availability) (Phase 1 & 2, Qty 2)'))
    assert.ok(pricing.includes('Phase 1: ₹ 800 per person'))
    assert.ok(pricing.includes('Selected ticket total: 2 x ₹ 1,800 = ₹ 3,600. Separate from package price.'))
  } finally { globalThis.fetch = nativeFetch }
})

test('chain vehicles alone show the optional transport refund note', async () => {
  const nativeFetch = globalThis.fetch
  globalThis.fetch = async path => new Response(await readFile(new URL(`../public${path}`, import.meta.url)))
  try {
    const draft = fresh()
    draft.packageItems = draft.packageItems.map(item => item.id === 'sonamarg-chain' ? { ...item, included: true } : item)
    const { pdf, textOnPage } = await capturePdfText(draft, [])
    const pricePage = pdf.internal.pages.findIndex(page => page?.join('\n').includes('Your payment breakdown.'))
    const priceText = textOnPage(pricePage)
    for (const phrase of ['Unused union cabs or chain vehicles? You don\'t pay.']) assert.ok(priceText.includes(phrase), phrase)
  } finally { globalThis.fetch = nativeFetch }
})

test('payment and final-page QR codes have clickable prompts and destinations', async () => {
  const nativeFetch = globalThis.fetch
  globalThis.fetch = async path => new Response(await readFile(new URL(`../public${path}`, import.meta.url)))
  try {
    const pdf = await buildEditableItineraryPdf(resizeItinerary(fresh(), 6), [])
    const finalPage = pdf.internal.pages[pdf.getNumberOfPages()].join('\n')
    const finalUrls = pdf.getPageInfo(pdf.getNumberOfPages()).pageContext.annotations.filter(annotation => annotation.type === 'link').map(annotation => annotation.options.url)
    assert.ok(finalPage.includes('CLICK FOR INSTAGRAM') && finalPage.includes('CLICK FOR WEBSITE'))
    assert.ok(finalUrls.filter(url => url === 'https://www.avelof.in').length >= 3, 'website QR links to the website')
    assert.ok(finalUrls.filter(url => url === 'https://www.instagram.com/avelof.in/').length >= 4, 'Instagram QR links to Instagram')
    const paymentPage = pdf.internal.pages.findIndex(page => page?.join('\n').includes('CLICK TO PAY'))
    assert.ok(paymentPage > 0, 'payment QR has a click prompt')
    assert.ok(pdf.getPageInfo(paymentPage).pageContext.annotations.some(annotation => annotation.type === 'link' && annotation.options.url.startsWith('upi://pay?')), 'payment QR links to UPI')
  } finally { globalThis.fetch = nativeFetch }
})

test('cover payment and package summaries use consistent alignment', async () => {
  const nativeFetch = globalThis.fetch
  globalThis.fetch = async path => new Response(await readFile(new URL(`../public${path}`, import.meta.url)))
  try {
    const { pdf, texts } = await capturePdfText(resizeItinerary(fresh(), 6), [])
    const coverTexts = texts.filter(entry => entry.page === 1)
    const websiteAddress = coverTexts.find(entry => String(entry.value).includes('www.avelof.in'))
    assert.ok(websiteAddress && websiteAddress.y < 35, 'website address sits in the green header above the homepage preview')
    assert.ok(Object.values(pdf.internal.collections.addImage_images).some(image => image.alias === '/images/itinerary-homepage-desktop.png'), 'desktop homepage screenshot is embedded')
    const advance = coverTexts.find(entry => String(entry.value).includes('20% ADVANCE'))
    const afterTrip = coverTexts.find(entry => String(entry.value).includes('80% AFTER THE TRIP'))
    assert.equal(advance?.y, afterTrip?.y, 'payment amounts share a baseline')
    for (const label of ['HOTEL CATEGORY', 'MEAL PLAN', 'SELECTED VEHICLE']) {
      const heading = coverTexts.find(entry => String(entry.value).includes(label))
      assert.ok(heading, `${label} appears on the cover`)
      const value = coverTexts.find(entry => entry.x === heading.x && entry.y > heading.y && entry.y < heading.y + 10)
      assert.ok(value, `${label} value aligns with its heading`)
    }
  } finally { globalThis.fetch = nativeFetch }
})

test('dynamic PDF embeds selected hotels and preserves the design, links and edited totals', async () => {
  const nativeFetch = globalThis.fetch
  globalThis.fetch = async path => {
    assert.match(path, /^\/(?:images\/|app-icon-512\.png$|hind-Hind-(?:Regular|Bold)\.ttf$)/)
    return new Response(await readFile(new URL(`../public${path}`, import.meta.url)))
  }
  try {
    const standardPdf = await buildEditableItineraryPdf(resizeItinerary(fresh(), 6), [])
    assert.ok(standardPdf.getNumberOfPages() >= 6, 'expanded checklist retains branded sections with adaptive pagination')
    assert.ok(standardPdf.output().includes('Aisha Khan'), 'guest name embedded in PDF title')
    const standardHotelPages = standardPdf.internal.pages.slice(1).filter(page => page.join('\n').includes('YOUR HOTEL STAYS'))
    assert.ok(standardHotelPages.length)
    assert.ok(standardHotelPages.some(page => page.join('\n').includes('Choose a specific property or enter its exact name.')))
    assert.ok(standardHotelPages.every(page => !page.join('\n').toLowerCase().includes('similar')))
    const draft = resizeItinerary(fresh(), 9)
    draft.pricePerPerson = 21000; draft.travellers = 4; draft.roomsPerNight = 3; draft.roomTypes = ['Double', 'Family', 'Double']; draft.roomExtraBeds = [false, false, true]
    draft.days[1] = destinationDay('Sonamarg', 1)
    draft.hotelNames.Sonamarg = { useCategory: false, name: '' }
    const pdfHotels = hotels.map(item => item.id === hotels[0].id ? { ...item, category: 'Premium - 3-star' } : item)
    const { pdf, textOnPage } = await capturePdfText(draft, pdfHotels)
    const content = Buffer.from(pdf.output('arraybuffer')).toString('latin1')
    assert.ok(content.startsWith('%PDF-'))
    assert.ok(pdf.getNumberOfPages() >= 7)
    const links = pdf.internal.pages.flatMap((_, index) => index ? pdf.getPageInfo(index).pageContext.annotations.filter(annotation => annotation.type === 'link').map(annotation => annotation.options.url) : [])
    for (const expected of ['https://www.avelof.in/#custom-trip', 'mailto:info@avelof.in', 'tel:+919149418161', 'https://www.instagram.com/avelof.in/']) assert.ok(links.includes(expected), expected)
    assert.ok(links.some(url => /\/hotels\//.test(url)), 'selected hotel names link to hotel details')
    assert.equal(links.some(url => /\/car-rentals\//.test(url)), false, 'vehicle photos and names remain non-clickable')
    for (let page = 1; page <= pdf.getNumberOfPages(); page++) {
      const urls = pdf.getPageInfo(page).pageContext.annotations.filter(annotation => annotation.type === 'link').map(annotation => annotation.options.url)
      for (const url of ['tel:+919149418161', 'mailto:info@avelof.in', 'https://www.avelof.in', 'https://www.instagram.com/avelof.in/']) assert.ok(urls.includes(url), `page ${page}: ${url}`)
    }
    assert.equal(links.includes(`https://www.avelof.in/hotels/${hotels[1].id}`), false, 'Deluxe hotel excluded from Premium')
    assert.ok(Object.keys(pdf.internal.collections.addImage_images).length >= 3)
    assert.ok(Object.values(pdf.internal.collections.addImage_images).some(image => image.alias === hotels[0].image), 'selected website hotel photograph is embedded')
    assert.ok(Object.values(pdf.internal.collections.addImage_images).some(image => image.alias.includes('/images/vehicles/')), 'selected website vehicle photograph is embedded')
    const pages = pdf.internal.pages.slice(1).map(page => page.join('\n'))
    const dayPages = pages.filter(page => page.includes('YOUR DAY-BY-DAY JOURNEY'))
    const dayText = dayPages.flatMap(page => [...page.matchAll(/\((.*?)\) Tj/g)].map(match => match[1])).join(' ')
    assert.equal(dayText.split('3 ROOMS PER NIGHT').length - 1, draft.days.length - 1, 'every overnight shows the shared room count')
    assert.equal(dayText.split('1 DOUBLE, 1 FAMILY, 1 DOUBLE + EXTRA BED').length - 1, draft.days.length - 1, 'every overnight shows the room types')
    const hotelText = pages.filter(page => page.includes('YOUR HOTEL STAYS')).flatMap(page => [...page.matchAll(/\((.*?)\) Tj/g)].map(match => match[1])).join(' ')
    assert.ok(hotelText.includes('3 ROOMS PER NIGHT') && hotelText.includes('1 DOUBLE, 1 FAMILY, 1 DOUBLE + EXTRA BED'))
    assert.ok(hotelText.includes(hotels[0].name), 'selected website hotel appears by its exact property name')
    assert.ok(!hotelText.toLowerCase().includes('similar'), 'hotel section does not imply unnamed alternatives')
    const pageText = page => [...page.matchAll(/\((.*?)\) Tj/g)].map(match => match[1]).join(' ')
    assert.ok(pageText(pages[0]).includes('20% ADVANCE') && pageText(pages[0]).includes('80% AFTER THE TRIP'))
    assert.ok(pages.some(page => page.includes('YOUR SELECTED VEHICLE')))
    assert.ok(!textOnPage(1).includes('₹ 21,000') && !pageText(pages[0]).includes('Total:'), 'cover page has no price')
    assert.ok(pageText(pages[0]).includes('Package price and inclusions are on the Know Your Package page.'))
    const pricePage = pages.find(page => page.includes('YOUR PACKAGE PRICE'))
    assert.ok(pricePage, 'price page exists')
    assert.ok(pages.findIndex(page => page.includes('Not included.')) < pages.indexOf(pricePage), 'price follows the inclusions and exclusions checklist')
    const priceText = textOnPage(pages.indexOf(pricePage) + 1)
    for (const expected of ['₹ 21,000', '₹ 84,000']) assert.ok(priceText.includes(expected), expected)
    const checklist = pages.find(page => page.includes('KNOW YOUR PACKAGE') || page.includes('Package details.'))
    assert.ok(checklist)
    assert.ok(pages.some(page => page.includes('Would you like anything else included?')))
    assert.ok(!pages.some(page => page.includes('Photos are illustrative. Dates and final arrangements')))
    const tipsPages = pages.filter(page => page.includes('Before you travel.'))
    assert.equal(tipsPages.length, 1)
    assert.ok(tipsPages[0].includes('Mobile network') && tipsPages[0].includes('Documents'))
    assert.ok(!tipsPages[0].includes('KNOW YOUR PACKAGE'))
    assert.ok(tipsPages[0].includes('Terms and conditions.'), 'standard guidance includes terms on the same page')
    for (const term of itineraryTerms) assert.ok(tipsPages[0].includes(term.title), term.title)
    const guidanceText = pageText(tipsPages[0])
    for (const phrase of ['Booking payments are non-refundable if you cancel.', 'provide supporting proof', 'will verify it', 'may consider a refund', 'refund is not guaranteed', 'separate unused union-cab refund']) {
      assert.ok(guidanceText.includes(phrase), phrase)
    }
    const noRooms = fresh()
    noRooms.roomsPerNight = null
    noRooms.roomTypes = []
    noRooms.roomExtraBeds = []
    noRooms.packageItems.find(item => item.id === 'accommodation').included = false
    const excludedPdf = await buildEditableItineraryPdf(noRooms, [])
    assert.ok(!excludedPdf.internal.pages.slice(1).some(page => page.join('\n').includes('ROOMS PER NIGHT')))
    const noTipsPdf = await buildEditableItineraryPdf({ ...fresh(), tips: [] }, [])
    const noTipsPages = noTipsPdf.internal.pages.slice(1).map(page => page.join('\n'))
    const noTipsTerms = noTipsPages.find(page => page.includes('Cancellation and medical emergencies'))
    assert.ok(noTipsTerms && noTipsTerms.includes('Before you travel.'), 'terms remain present when every tip is removed')
    for (const term of itineraryTerms) assert.ok(noTipsTerms.includes(term.title), term.title)
    for (const [roomTypes, selection, expected] of [[['Double', 'Double', 'Double'], [false, false, false], '3 DOUBLE'], [['Double', 'Double', 'Double'], [true, true, true], '3 DOUBLE + EXTRA BED'], [['Triple', 'Family', 'Triple'], [false, false, false], '2 TRIPLE, 1 FAMILY']]) {
      const arrangementPdf = await buildEditableItineraryPdf({ ...fresh(), roomsPerNight: 3, roomTypes, roomExtraBeds: selection }, [])
      const text = arrangementPdf.internal.pages.slice(1).flatMap(page => [...page.join('\n').matchAll(/\((.*?)\) Tj/g)].map(match => match[1])).join(' ')
      assert.ok(text.includes(expected), expected)
    }
    const longDraft = resizeItinerary(fresh(), 15)
    longDraft.tips = Array.from({ length: 8 }, (_, index) => ({ title: `Travel tip ${index + 1}`, detail: 'Carry your documents and suitable clothing for the weather. '.repeat(4) }))
    const longPdf = await buildEditableItineraryPdf(longDraft, [])
    assert.ok(longPdf.getNumberOfPages() > pdf.getNumberOfPages(), 'long journeys and tips expand pagination')
    const longTipsPages = longPdf.internal.pages.slice(1).map(page => page.join('\n')).filter(page => page.includes('Before you travel.'))
    assert.equal(longTipsPages.length, 1, 'all eight long tips remain on one dedicated page')
    for (let index = 1; index <= 8; index++) assert.ok(longTipsPages[0].includes(`Travel tip ${index}`))
    const longPages = longPdf.internal.pages.slice(1).map(page => page.join('\n'))
    const termsIndex = longPages.findIndex(page => page.includes('Cancellation and medical emergencies'))
    assert.ok(termsIndex >= longPages.indexOf(longTipsPages[0]), 'terms follow the travel guidance even when continued')
    for (const term of itineraryTerms) assert.ok(longPages[termsIndex].includes(term.title), term.title)
  } finally { globalThis.fetch = nativeFetch }
})

test('every day offers at least eight real website photos and Pahalgam includes ABC valleys without Sonamarg pass trips', async () => {
  for (const name of [...destinations.map(place => place.name), 'Jammu', 'Katra']) {
    const images = destinationImages(name)
    assert.ok(images.length >= 8, name)
    assert.equal(new Set(images).size, images.length)
    for (const image of images) await readFile(new URL(`../public${image}`, import.meta.url))
  }
  const pahalgam = destinationDay('Pahalgam', 1)
  assert.deepEqual(pahalgam.bullets, ['Aru Valley', 'Betaab Valley', 'Chandanwari'])
  for (const valley of pahalgam.bullets) assert.ok(pahalgam.detail.includes(valley))
  const sonamarg = destinationDay('Sonamarg', 1)
  assert.doesNotMatch([sonamarg.title, sonamarg.detail, ...sonamarg.bullets].join(' '), /zoji\s*la/i)
  assert.deepEqual(itineraryContact, { name: 'Mr. Rohyat Naik', phone: '9149418161' })
})

test('day trips return to Srinagar, leisure follows the previous night and route edits propagate', () => {
  let draft = resizeItinerary(fresh(), 5)
  draft = updateDayPlan(draft, 1, { destination: 'Sonamarg', overnight: 'Sonamarg' })
  assert.deepEqual(overnightOptions(draft, 1), ['Sonamarg', 'Srinagar'])
  draft = updateDayPlan(draft, 1, { overnight: 'Srinagar', overnightType: 'Houseboat' })
  assert.ok(itineraryDraftSchema.safeParse(draft).success)
  assert.equal(draft.days[1].title, 'Srinagar to Sonamarg - Return to Srinagar')
  assert.match(draft.days[1].detail, /return to Srinagar/)
  assert.ok(draft.days[1].bullets.includes('Sind River'))
  assert.equal(draft.days[1].bullets.includes('Dal Lake'), false)
  draft = updateDayPlan(draft, 2, { dayType: 'Leisure' })
  assert.equal(draft.days[2].destination, 'Srinagar')
  assert.deepEqual(overnightOptions(draft, 2), ['Srinagar'])
  draft = updateDayPlan(draft, 1, { overnight: 'Sonamarg' })
  assert.equal(draft.days[1].overnightType, 'Hotel')
  assert.equal(draft.days[2].destination, 'Sonamarg')
  assert.equal(draft.days[2].overnight, 'Sonamarg')
  assert.equal(draft.days[2].title, 'Leisure day in Sonamarg')
  assert.ok(itineraryDraftSchema.safeParse(draft).success)
  draft = updateDayPlan(draft, 2, { dayType: 'Travel', destination: 'Pahalgam', overnight: 'Srinagar' })
  assert.match(draft.days[2].title, /Sonamarg to Pahalgam - Return to Srinagar/)
  assert.equal(draft.days[2].image, destinationDay('Pahalgam', 2).image)
  assert.ok(itineraryDraftSchema.safeParse(draft).success)
})

test('reordering, removing and resizing days preserve overnight continuity and departure routes', () => {
  let draft = resizeItinerary(fresh(), 5)
  draft = updateDayPlan(draft, 1, { destination: 'Sonamarg', overnight: 'Sonamarg' })
  draft = updateDayPlan(draft, 2, { dayType: 'Leisure' })
  draft = updateDayPlan(draft, 3, { destination: 'Pahalgam', overnight: 'Pahalgam' })
  assert.equal(draft.days[4].title, 'Pahalgam to Srinagar - Departure')
  const [arrival, sonamarg, leisure, pahalgam, departure] = draft.days
  const reordered = synchronizeItinerary({ ...draft, days: [arrival, leisure, sonamarg, pahalgam, departure] }, draft)
  assert.equal(reordered.days[1].title, 'Leisure day in Srinagar')
  assert.equal(reordered.days[1].overnight, 'Srinagar')
  const removed = synchronizeItinerary({ ...draft, days: [arrival, leisure, pahalgam, departure] }, draft)
  assert.equal(removed.days[1].destination, 'Srinagar')
  assert.equal(removed.days[2].title, 'Srinagar to Pahalgam')
  const shortened = resizeItinerary(draft, 2)
  assert.equal(shortened.days[1].title, 'Departure from Srinagar')
  const edited = updateDayPlan(draft, 1, { title: 'A guest-specific day title', detail: 'Keep this custom plan.' })
  assert.equal(edited.days[1].title, 'A guest-specific day title')
  assert.equal(edited.days[1].detail, 'Keep this custom plan.')
  for (const route of [reordered, removed, shortened, resizeItinerary(draft, 15), edited]) {
    assert.ok(itineraryDraftSchema.safeParse(route).success)
  }
  const invalid = structuredClone(draft)
  invalid.days[1].overnight = 'Gulmarg'
  assert.equal(itineraryDraftSchema.safeParse(invalid).success, false)
})

test('hotel names default to tier categories and custom names never borrow unrelated photos', () => {
  const draft = fresh()
  for (const tier of ['deluxe', 'premium', 'luxury']) {
    draft.tier = tier
    assert.equal(stayDisplayName(draft, 'Srinagar'), `${tier[0].toUpperCase()}${tier.slice(1)} hotel`)
    assert.equal(stayDisplayName(draft, 'Srinagar', 'Houseboat'), `${tier[0].toUpperCase()}${tier.slice(1)} houseboat`)
  }
  assert.deepEqual(selectedStayHotels(draft, hotels, 'Srinagar', 'Houseboat'), [])
  draft.hotelNames['Srinagar (Houseboat)'] = { useCategory: false, name: 'My chosen houseboat' }
  assert.equal(stayDisplayName(draft, 'Srinagar', 'Houseboat'), 'My chosen houseboat')
  assert.deepEqual(selectedStayHotels(draft, hotels, 'Srinagar', 'Houseboat'), [])
  draft.hotelNames['Srinagar (Houseboat)'] = { useCategory: true, name: 'My chosen houseboat' }
  assert.equal(stayDisplayName(draft, 'Srinagar', 'Houseboat'), 'Luxury houseboat')
  draft.hotelNames['Srinagar (Houseboat)'] = { useCategory: false, name: '' }
  assert.equal(selectedStayHotels(draft, hotels, 'Srinagar', 'Houseboat').length, 1)
  draft.hotelChoices['Srinagar (Houseboat)'] = [hotels[2].id]
  draft.hotelNames['Srinagar (Houseboat)'].useCategory = true
  assert.equal(selectedStayHotels(draft, hotels, 'Srinagar', 'Houseboat')[0].id, hotels[2].id, 'explicit website photos remain in category mode')
  assert.equal(stayDisplayName(draft, 'Srinagar', 'Houseboat'), 'Luxury houseboat')
})

test('simplified checklist and meal dropdown remain synchronized without changing lunch or custom wording', () => {
  let draft = fresh()
  assert.equal(draft.packageItems.length, 18)
  assert.equal(draft.packageItems[0].label, 'Hotel stays')
  assert.equal(draft.packageItems.filter(item => /boots|jackets|sweaters/i.test(item.label)).length, 1)
  for (const id of ['heating', 'gulmarg-union', 'personal', 'jackets', 'sweaters']) assert.equal(draft.packageItems.some(item => item.id === id), false)
  draft.packageItems.find(item => item.id === 'lunch').included = true
  draft.packageItems.find(item => item.id === 'breakfast').label = 'Breakfast at the hotel'
  for (const choice of ['both', 'breakfast', 'dinner', 'none']) {
    draft = changeItineraryMeals(draft, choice)
    assert.equal(itineraryMealChoice(draft), choice)
    assert.equal(draft.packageItems.find(item => item.id === 'lunch').included, true)
    assert.equal(draft.packageItems.find(item => item.id === 'breakfast').label, 'Breakfast at the hotel')
    assert.ok(itineraryDraftSchema.safeParse(draft).success)
  }
  draft.packageItems = draft.packageItems.filter(item => !['breakfast', 'dinner'].includes(item.id))
  draft = changeItineraryMeals(draft, 'both')
  assert.equal(itineraryMealChoice(draft), 'both')
  assert.equal(draft.packageItems.filter(item => item.id === 'breakfast').length, 1)
})
