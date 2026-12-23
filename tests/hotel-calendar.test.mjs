import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chromium } from 'playwright'

const origin = process.env.AVELOF_HOTEL_TEST_URL || 'http://localhost:8792'
const id = 'f85d09ef-0222-4bc5-8842-f59c647791c7'
const hotel = {
  id, hotelId: 'AVELOF_HTL_10003SRG', name: 'Hotel Crown Prince', location: 'Srinagar', category: 'Premium',
  description: 'Comfortable hotel rooms in the heart of Srinagar.', price: 2310, originalPrice: 3000, discountPercent: 23,
  roomRates: [{ roomType: 'Deluxe', count: 6, price: 2310, originalPrice: 3000 }, { roomType: 'Family', count: 3, price: 4620, originalPrice: 6000 }],
  roomTypes: ['Deluxe (6 rooms)', 'Family (3 rooms)'], totalRooms: 9, mealPlan: 'Room only', heating: 'Centralised heating', hotColdAc: true,
  amenities: ['Wi-Fi'], highlights: ['Near the market'], checkIn: '14:00', checkOut: '11:00',
  breakfastPrice: 200, dinnerPrice: 300, photos: [`/api/hotel-images/${id}/0`],
}

test('hotel bargaining enquiry keeps options and online price without selecting a room type', async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  const page = await browser.newPage({ viewport: { width: 390, height: 900 }, reducedMotion: 'reduce' })
  const { originalPrice, discountPercent, breakfastPrice, dinnerPrice, ...details } = hotel
  void originalPrice; void discountPercent; void breakfastPrice; void dinnerPrice
  const publicHotel = { ...details, price: 0, pricesOnRequest: true, mealOptionsAvailable: true, extraBedAvailable: true, roomRates: details.roomRates.map(({ roomType }) => ({ roomType, price: 0 })) }
  let enquiry
  await page.route('**/api/pricing*', (route) => route.fulfill({ json: { discountPercent: 23, version: 1 } }))
  await page.route('**/api/hotels*', (route) => route.fulfill({ json: { hotels: [publicHotel], total: 1, page: 1, pageSize: 25 } }))
  await page.route('**/api/enquiries', (route) => {
    enquiry = route.request().postDataJSON()
    return route.fulfill({ status: 201, json: { saved: true, requestReference: enquiry.reference, reference: 'AVELOF_HTL_10001' } })
  })
  await page.route('**/api/hotel-images/**', (route) => route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"/>' }))
  try {
    await page.goto(`${origin}/hotels`)
    const card = page.locator('.hotel-card')
    await card.waitFor()
    assert.match(await card.innerText(), /Tell us your price\. Let's bargain\./)
    assert.doesNotMatch(await card.innerText(), /₹\s*(?:2,310|3,000)/)
    for (const width of [320, 390, 820, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
    }
    await card.getByRole('button', { name: 'Bargain Now', exact: true }).click()
    const form = page.locator('.enquiry-form')
    assert.equal(await form.getByLabel('Name', { exact: true }).getAttribute('autocomplete'), 'name')
    assert.equal(await form.getByLabel('Phone number').getAttribute('autocomplete'), 'tel')
    assert.equal(await form.getByLabel("Anything else you'd like? (optional)").count(), 0)
    assert.equal(await form.locator('.enquiry-section-heading').count(), 2)
    for (const name of ['Breakfast', 'Dinner', 'Extra bed for room 1']) {
      assert.equal(await form.getByLabel(name, { exact: true }).locator('xpath=ancestor::label').locator('svg[aria-hidden="true"]').count(), 1)
    }
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      assert.equal(await form.evaluate((element) => element.scrollWidth > element.clientWidth), false)
      const checkIn = await form.getByLabel('Check-in date', { exact: true }).boundingBox()
      const checkOut = await form.getByLabel('Check-out date', { exact: true }).boundingBox()
      if (width >= 390) assert.ok(Math.abs(checkIn.y - checkOut.y) < 1, `hotel dates share a row at ${width}px`)
      for (const name of ['check-in', 'check-out']) {
        const icon = await form.getByRole('button', { name: `Open ${name} date calendar` }).boundingBox()
        const input = await form.getByLabel(`${name === 'check-in' ? 'Check-in' : 'Check-out'} date`, { exact: true }).boundingBox()
        assert.ok(icon.y >= input.y && icon.y + icon.height <= input.y + input.height + 1)
      }
    }
    await form.getByLabel('Name', { exact: true }).fill('Test Guest')
    await form.getByLabel('Phone number').fill('9876543210')
    await form.getByLabel('Check-in date', { exact: true }).fill('2027-01-05')
    await form.getByLabel('Check-out date', { exact: true }).fill('2027-01-07')
    assert.equal(await form.getByLabel('Room type', { exact: true }).count(), 0)
    assert.equal(await form.getByLabel('Your desired total budget for the stay (₹, optional)').count(), 0)
    await form.getByRole('button', { name: 'Increase Adults' }).click()
    assert.equal(await form.getByLabel('Adults', { exact: true }).inputValue(), '3')
    await form.getByRole('button', { name: 'Decrease Adults' }).click()
    assert.equal(await form.getByLabel('Adults', { exact: true }).inputValue(), '2')
    await form.getByLabel('Adults', { exact: true }).fill('6')
    await form.getByRole('button', { name: 'Increase Children (5 years+)' }).click()
    await form.getByLabel('Children (5 years+)', { exact: true }).fill('2')
    assert.equal(await form.getByLabel('Number of rooms', { exact: true }).inputValue(), '1')
    await form.getByRole('button', { name: 'Increase Number of rooms' }).click()
    await form.getByLabel('Lowest total price found online for this stay (₹, optional)').fill('5500')
    await form.getByLabel('Breakfast', { exact: true }).check()
    await form.getByLabel('Dinner', { exact: true }).check()
    await form.getByLabel('Extra bed for room 1').check()
    assert.equal(await form.locator('.hotel-meal-options label:has(input:checked)').count(), 3)
    for (const theme of ['light', 'dark']) {
      await page.evaluate((value) => { document.documentElement.dataset.theme = value }, theme)
      const selected = await form.getByLabel('Breakfast', { exact: true }).locator('xpath=ancestor::label').evaluate((label) => getComputedStyle(label).backgroundColor)
      const unselected = await form.getByLabel('Extra bed for room 2').locator('xpath=ancestor::label').evaluate((label) => getComputedStyle(label).backgroundColor)
      assert.notEqual(selected, unselected, `${theme} theme distinguishes selected options`)
      assert.equal(await form.evaluate((element) => element.scrollWidth > element.clientWidth), false)
    }
    await form.getByLabel('Extra bed for room 2').check()
    await form.getByRole('button', { name: 'Decrease Number of rooms' }).click()
    assert.equal(await form.getByLabel('Extra bed for room 1').isChecked(), true)
    assert.equal(await form.getByLabel('Extra bed for room 2').count(), 0)
    await form.getByRole('button', { name: 'Increase Number of rooms' }).click()
    assert.equal(await form.getByLabel('Extra bed for room 2').isChecked(), false)
    await form.getByLabel('Extra bed for room 1').uncheck()
    await form.getByLabel('Extra bed for room 2').check()
    await form.getByRole('button', { name: 'Submit enquiry', exact: true }).click()
    await page.getByRole('heading', { name: 'Thank you for submitting your details.' }).waitFor()
    assert.equal(enquiry.fields.desiredBudget, undefined)
    assert.equal(enquiry.fields.roomType, undefined)
    assert.equal(enquiry.fields.roomCount, '2')
    assert.equal(enquiry.fields.lowestOnlinePrice, '5500')
    assert.equal(enquiry.fields.breakfast, 'Included')
    assert.equal(enquiry.fields.dinner, 'Included')
    assert.equal(enquiry.fields.extraBed, 'Included')
    assert.equal(enquiry.fields.extraBedRooms, '2')
    assert.equal(enquiry.fields.customDetails, undefined)
    assert.equal(enquiry.fields.hotelPriceBreakdown, undefined)
    assert.match(enquiry.fields.hotelStayEstimate, /Quote requested/)
  } finally { await browser.close() }
})

test('hotel owner can prepare a WhatsApp quote without marking it as sent', async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  const page = await browser.newPage({ viewport: { width: 390, height: 900 } })
  const record = { reference: 'AVELOF_HTL_10001', kind: 'hotel', status: 'received', statusVersion: 0, statusUpdatedAt: null, createdAt: '2026-12-22T10:00:00Z', fields: { fullName: 'Test Guest', phoneNumber: '9876543210', preferredStay: 'Hotel Crown Prince', checkInDate: '2027-01-05', checkOutDate: '2027-01-07', desiredBudget: '5000', lowestOnlinePrice: '5500', extraBedRooms: '2' } }
  await page.route('**/api/enquiry-access*', (route) => route.fulfill({ json: { enquiries: [record], total: 1, page: 1, pageSize: 25 } }))
  await page.route('**/api/pricing*', (route) => route.fulfill({ json: { discountPercent: 23, version: 1 } }))
  try {
    await page.goto(`${origin}/admin/panel`)
    await page.getByText('AVELOF_HTL_10001', { exact: true }).first().click()
    assert.match(await page.locator('.enquiry-detail-list').innerText(), /Lowest online total \(₹\)\s+5500/)
    assert.match(await page.locator('.enquiry-detail-list').innerText(), /Extra beds requested for\s+Room 2/)
    await page.getByLabel('Total quote including taxes (₹)').fill('4800')
    const link = page.getByRole('link', { name: 'Open WhatsApp with quote' })
    const url = new URL(await link.getAttribute('href'))
    assert.equal(url.pathname, '/919876543210')
    assert.match(url.searchParams.get('text'), /₹4,800, including taxes/)
    assert.match(url.searchParams.get('text'), /not a booking confirmation/)
    assert.match(await page.locator('.enquiry-summary').innerText(), /Review and send it yourself/)
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
  } finally { await browser.close() }
})

test('hotel bargaining action stays visible above details on mobile and desktop', async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  const page = await browser.newPage({ reducedMotion: 'reduce' })
  await page.route('**/api/pricing', (route) => route.fulfill({ json: { discountPercent: 23, version: 1 } }))
  await page.route('**/api/hotels*', (route) => route.fulfill({ json: { hotels: [hotel], total: 1, page: 1, pageSize: 25 } }))
  await page.route('**/api/hotel-images/**', (route) => route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"/>' }))
  try {
    for (const width of [320, 390, 560, 768, 820, 821, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      await page.goto(`${origin}/hotels/${id}`)
      const panel = page.locator('.hotel-detail-layout .detail-aside')
      const button = panel.getByRole('button', { name: 'Bargain Now', exact: true })
      await button.waitFor()
      assert.equal(await button.isVisible(), true)
      const rateBounds = await panel.locator('.hotel-rates').boundingBox()
      const buttonBounds = await button.boundingBox()
      assert.ok(buttonBounds.y >= rateBounds.y + rateBounds.height, 'Bargain Now follows the room details')
      assert.equal(await page.locator('.hotel-end-booking').isVisible(), width <= 820)
      if (width <= 820) {
        const details = await page.locator('.detail-body').boundingBox()
        assert.ok(buttonBounds.y + buttonBounds.height <= details.y, 'Top action precedes hotel details')
        assert.ok(buttonBounds.height >= 40)
      } else {
        assert.equal(await panel.evaluate((element) => getComputedStyle(element).position), 'sticky')
      }
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
      await button.click()
      const form = page.locator('.enquiry-form')
      await form.waitFor()
      assert.equal(await form.getByLabel('Room type', { exact: true }).count(), 0)
      assert.equal(await form.getByLabel('Number of rooms', { exact: true }).inputValue(), '1')
      assert.match(await form.innerText(), /Hotel Crown Prince/)
    }
  } finally { await browser.close() }
})

test('hotel calendars allow date selection without disclosing rates', async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  const page = await browser.newPage({ viewport: { width: 390, height: 900 } })
  await page.route('**/api/pricing', (route) => route.fulfill({ json: { discountPercent: 23, version: 1 } }))
  await page.route('**/api/hotels*', (route) => route.fulfill({ json: { hotels: [hotel], total: 1, page: 1, pageSize: 25 } }))
  await page.route('**/api/hotel-images/**', (route) => route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"/>' }))
  try {
    await page.goto(`${origin}/hotels`)
    await page.locator('.hotel-card').getByRole('button', { name: 'Bargain Now', exact: true }).click()
    const form = page.locator('.enquiry-form')
    assert.equal(await form.getByLabel('Start date', { exact: true }).count(), 0)
    assert.equal(await form.getByLabel('End date', { exact: true }).count(), 0)
    await form.getByLabel('Check-in date', { exact: true }).fill('2099-12-05')
    await form.getByLabel('Check-out date', { exact: true }).fill('2099-12-07')
    assert.equal(await form.getByText('View check-in date options').count(), 0)
    assert.equal(await form.getByText('View check-out calendar').count(), 0)
    const checkInCalendar = form.getByRole('button', { name: 'Open check-in date calendar' })
    await checkInCalendar.click()
    assert.equal(await checkInCalendar.getAttribute('aria-expanded'), 'true')
    const calendar = form.getByRole('dialog', { name: 'December 2099', exact: true })
    await calendar.waitFor()
    assert.equal(await calendar.getByRole('button', { name: /₹/ }).count(), 0)
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      assert.equal(await calendar.evaluate((element) => element.scrollWidth > element.clientWidth), false)
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
    }
    await page.setViewportSize({ width: 390, height: 900 })
    await calendar.getByRole('button', { name: '5 December 2099', exact: true }).press('ArrowRight')
    assert.ok((await page.locator(':focus').getAttribute('aria-label')).includes('6 December 2099'))
    await page.locator(':focus').press('Enter')
    assert.equal(await form.getByLabel('Check-in date', { exact: true }).inputValue(), '2099-12-06')
    await form.getByLabel('Check-in date', { exact: true }).fill('2099-12-05')
    await form.getByRole('button', { name: 'Open check-out date calendar' }).click()
    assert.equal(await calendar.getByRole('button', { name: '5 December 2099', exact: true }).isDisabled(), true)
    assert.equal(await calendar.locator('small').count(), 0)
    assert.equal((await calendar.innerText()).includes('₹'), false)
    assert.equal(await calendar.getByRole('button', { name: /₹/ }).count(), 0)
    assert.ok((await calendar.innerText()).includes('check-out date is not charged'))
    await calendar.getByRole('button', { name: '6 December 2099', exact: true }).click()
    assert.equal(await form.getByLabel('Check-out date', { exact: true }).inputValue(), '2099-12-06')
    await form.getByRole('button', { name: 'Open check-out date calendar', exact: true }).click()
    await calendar.getByRole('button', { name: 'Close check-out calendar' }).click()
    await form.getByRole('button', { name: 'Open check-in date calendar' }).click()
    await calendar.getByRole('button', { name: 'Next month' }).click()
    const january = form.getByRole('dialog', { name: 'January 2100', exact: true })
    assert.equal(await january.getByRole('button', { name: /₹/ }).count(), 0)
    await january.getByRole('button', { name: 'Previous month' }).click()
    await calendar.press('Escape')
    assert.equal(await form.getByRole('dialog').count(), 0)
    assert.equal(await checkInCalendar.getAttribute('aria-expanded'), 'false')
    assert.equal(await checkInCalendar.evaluate((button) => button === document.activeElement), true)
    assert.equal(await form.count(), 1, 'Escape closes the calendar, not the enquiry')
  } finally { await browser.close() }
})

test('request-only hotel rooms accept dates and save an enquiry without a zero total', async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  const page = await browser.newPage({ viewport: { width: 390, height: 900 } })
  let enquiry
  const requestHotel = {
    ...hotel, price: 0, originalPrice: 0, totalRooms: 0, breakfastPrice: 0, dinnerPrice: 0,
    roomRates: [
      { roomType: 'Deluxe', price: 0 },
      { roomType: 'Room details on request', price: 0 },
    ],
    roomTypes: ['Deluxe', 'Room details on request'],
  }
  await page.route('**/api/pricing', (route) => route.fulfill({ json: { discountPercent: 23, version: 1 } }))
  await page.route('**/api/hotels*', (route) => route.fulfill({ json: { hotels: [requestHotel], total: 1, page: 1, pageSize: 25 } }))
  await page.route('**/api/enquiries', (route) => {
    enquiry = route.request().postDataJSON()
    return route.fulfill({ status: 201, json: { saved: true, requestReference: enquiry.reference, reference: 'AVELOF_HTL_10001' } })
  })
  await page.route('**/api/hotel-images/**', (route) => route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"/>' }))
  try {
    await page.goto(`${origin}/hotels`)
    const card = page.locator('.hotel-card')
    await card.waitFor()
    assert.ok((await card.locator('.hotel-rates').innerText()).includes("Tell us your price. Let's bargain."))
    assert.doesNotMatch(await card.locator('.hotel-rates').innerText(), /₹0(?:\D|$)/)
    await card.getByRole('button', { name: 'Bargain Now', exact: true }).click()
    const form = page.locator('.enquiry-form')
    await form.waitFor()
    assert.equal(await form.getByLabel('Room type', { exact: true }).count(), 0)
    assert.equal(await form.getByLabel('Breakfast', { exact: true }).count(), 1)
    assert.equal(await form.getByLabel('Extra bed for room 1').count(), 1)
    assert.ok((await form.locator('.hotel-rates').innerText()).includes('Breakfast'))
    assert.doesNotMatch(await form.locator('.hotel-rates').innerText(), /₹0(?:\D|$)/)
    await form.getByLabel('Check-in date', { exact: true }).fill('2026-12-05')
    await form.getByLabel('Check-out date', { exact: true }).fill('2026-12-07')
    await form.getByLabel('Name', { exact: true }).fill('Request Price Guest')
    await form.getByLabel('Phone number').fill('9876543210')
    await form.getByRole('button', { name: 'Submit enquiry', exact: true }).click()
    await page.getByRole('heading', { name: 'Thank you for submitting your details.' }).waitFor()
    assert.equal(enquiry.fields.roomType, undefined)
    assert.equal(enquiry.fields.lowestOnlinePrice, '')
    assert.equal(enquiry.fields.extraBedRooms, undefined)
    assert.match(enquiry.fields.hotelStayEstimate, /Quote requested/)
    assert.equal(enquiry.fields.hotelPriceBreakdown, undefined)
    assert.doesNotMatch(JSON.stringify(enquiry.fields), /₹0/)
  } finally { await browser.close() }
})

test('named family rooms keep their stated occupancy on hotel details', async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  const page = await browser.newPage({ viewport: { width: 390, height: 900 } })
  const familyHotel = {
    ...hotel, price: 2000, originalPrice: 3000, roomRates: [{ roomType: 'Family', count: 3, price: 2000, originalPrice: 3000 }],
    roomTypes: ['Family (3 rooms)'], totalRooms: 3,
  }
  await page.route('**/api/pricing', (route) => route.fulfill({ json: { discountPercent: 23, version: 1 } }))
  await page.route('**/api/hotels*', (route) => route.fulfill({ json: { hotels: [familyHotel], total: 1, page: 1, pageSize: 25 } }))
  await page.route('**/api/hotel-images/**', (route) => route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"/>' }))
  try {
    await page.goto(`${origin}/hotels/${id}`)
    const familyRoom = page.locator('.hotel-room-types-available li').filter({ hasText: 'Family room' })
    await familyRoom.waitFor()
    assert.match(await familyRoom.innerText(), /4 people per room/)
  } finally { await browser.close() }
})
