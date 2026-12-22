import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chromium } from 'playwright'

const origin = process.env.AVELOF_TRIP_PLANNER_TEST_URL || 'http://127.0.0.1:8792'

test('planner follows package defaults and stitches custom day trips through Srinagar', async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
  await page.route('**/api/hotels*', (route) => route.fulfill({ json: { hotels: [], total: 0, page: 1, pageSize: 25 } }))

  try {
    await page.goto(origin)
    const planner = page.locator('.trip-planner')
    const place = (name) => planner.locator('.planner-place-card').filter({ has: page.getByText(name, { exact: true }) }).getByRole('checkbox')
    const advanceToHotels = async () => {
      await planner.getByRole('button', { name: 'Next: vehicle' }).click()
      await planner.getByRole('button', { name: 'Next: activities' }).click()
      await planner.getByRole('button', { name: 'Next: hotels' }).click()
    }

    await planner.getByLabel('Start date').fill('2099-06-01')
    await planner.getByLabel('End date').fill('2099-06-05')
    await planner.getByRole('button', { name: 'Next: places' }).click()
    assert.equal(await place('Srinagar').isChecked(), true)
    assert.equal(await place('Gulmarg').isChecked(), true)
    assert.equal(await place('Pahalgam').isChecked(), true)
    assert.equal(await place('Sonamarg').isChecked(), false)
    await advanceToHotels()

    let days = planner.locator('.day-plan')
    assert.equal(await days.count(), 5)
    assert.match(await days.nth(1).innerText(), /Srinagar to Gulmarg day trip, return to Srinagar/)
    assert.match(await days.nth(2).innerText(), /Srinagar to Pahalgam/)
    assert.match(await days.nth(2).innerText(), /Stay in Pahalgam/)
    assert.match(await days.nth(3).innerText(), /Pahalgam to Srinagar/)

    await planner.getByRole('button', { name: /Step 2: Places/ }).click()
    await planner.getByRole('radio', { name: 'Pahalgam to Gulmarg' }).check()
    await advanceToHotels()
    assert.match(await days.nth(1).innerText(), /Srinagar to Pahalgam/)
    assert.match(await days.nth(2).innerText(), /Pahalgam to Gulmarg/)
    assert.match(await days.nth(2).innerText(), /Stay in Gulmarg/)
    await planner.getByRole('button', { name: /Step 2: Places/ }).click()
    await planner.getByRole('radio', { name: 'Comfort: Gulmarg day trip' }).check()
    await advanceToHotels()

    await planner.getByRole('button', { name: 'Stay in Gulmarg', exact: true }).click()
    assert.match(await days.nth(2).innerText(), /Gulmarg to Pahalgam/)
    assert.match(await days.nth(2).innerText(), /Stay in Pahalgam/)
    assert.equal(await days.nth(2).getByRole('button', { name: 'Stay in Srinagar', exact: true }).count(), 0)

    await planner.getByRole('button', { name: /Step 1: Date/ }).click()
    await planner.getByLabel('End date').fill('2099-06-06')
    await planner.getByRole('button', { name: 'Next: places' }).click()
    assert.equal(await place('Sonamarg').isChecked(), true)
    assert.equal(await planner.getByRole('radio', { name: 'Gulmarg to Pahalgam' }).isChecked(), true)
    await place('Sonamarg').uncheck()
    await place('Doodhpathri').check()
    await advanceToHotels()

    days = planner.locator('.day-plan')
    assert.equal(await days.count(), 6)
    assert.match(await days.nth(1).innerText(), /Srinagar to Doodhpathri day trip, return to Srinagar/)
    assert.match(await days.nth(1).innerText(), /Stay in Srinagar/)
    assert.equal(await planner.getByRole('button', { name: 'Stay in Sonamarg', exact: true }).count(), 0)
    assert.match(await days.nth(2).innerText(), /Srinagar to Gulmarg/)
    assert.match(await days.nth(2).innerText(), /Stay in Gulmarg/)
    assert.match(await days.nth(3).innerText(), /Gulmarg to Pahalgam/)
    assert.match(await days.nth(3).innerText(), /Stay in Pahalgam/)
    assert.match(await days.nth(4).innerText(), /Pahalgam to Srinagar/)

    await planner.getByRole('button', { name: /Step 2: Places/ }).click()
    await planner.getByRole('radio', { name: 'Pahalgam to Gulmarg' }).check()
    await advanceToHotels()
    days = planner.locator('.day-plan')
    assert.match(await days.nth(2).innerText(), /Srinagar to Pahalgam/)
    assert.match(await days.nth(2).innerText(), /Stay in Pahalgam/)
    assert.match(await days.nth(3).innerText(), /Pahalgam to Gulmarg/)
    assert.match(await days.nth(3).innerText(), /Stay in Gulmarg/)
  } finally {
    await browser.close()
  }
})

test('planner excludes request-only hotel rates from estimates and calls them out', async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
  const id = '00000000-0000-4000-8000-000000000091'
  const hotel = {
    id, hotelId: 'AVELOF_HTL_10091SRG', name: 'Srinagar Price Request Stay', propertyType: 'Hotel',
    location: 'Srinagar', category: 'Premium', description: 'A Srinagar hotel available by enquiry.',
    price: 0, pricesOnRequest: true, mealOptionsAvailable: true, extraBedAvailable: true, roomRates: [{ roomType: 'Room details on request', price: 0 }],
    roomTypes: ['Room details on request'], mealPlan: 'Room only',
    heating: 'Room heaters', hotColdAc: false, amenities: ['Wi-Fi'], highlights: ['Near the market'],
    checkIn: '14:00', checkOut: '11:00', photos: [`/api/hotel-images/${id}/0`], averageRating: null, reviewCount: 0,
  }
  let enquiry
  await page.route('**/api/hotels*', (route) => route.fulfill({ json: { hotels: [hotel], total: 1, page: 1, pageSize: 25 } }))
  await page.route('**/api/hotel-images/**', (route) => route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"/>' }))
  await page.route('**/api/enquiries', (route) => {
    enquiry = route.request().postDataJSON()
    return route.fulfill({ status: 201, json: { saved: true, requestReference: enquiry.reference, reference: 'AVELOF_CSTM_10091' } })
  })
  try {
    await page.goto(origin)
    const planner = page.locator('.trip-planner')
    await planner.getByLabel('Start date').fill('2099-06-01')
    await planner.getByLabel('End date').fill('2099-06-05')
    await planner.getByRole('button', { name: 'Next: places' }).click()
    await planner.getByRole('button', { name: 'Next: vehicle' }).click()
    await planner.getByRole('button', { name: 'Next: activities' }).click()
    await planner.getByRole('button', { name: 'Next: hotels' }).click()
    const card = planner.locator('.planner-hotel-card').filter({ hasText: hotel.name }).first()
    await card.locator('.planner-hotel-tile').click()
    assert.equal(await card.locator('.hotel-rates strong').innerText(), "Tell us your price. Let's bargain.")
    await card.getByLabel('Breakfast', { exact: true }).check()
    await card.getByLabel('Request one extra bed per room').check()
    const estimate = await planner.locator('.planner-trip-estimate').innerText()
    assert.match(estimate, /selected hotel stay needs a price quote/i)
    assert.doesNotMatch(estimate, /₹0/)
    await planner.getByRole('button', { name: 'Continue with this plan' }).click()
    const form = page.locator('.enquiry-form')
    await form.getByLabel('Name', { exact: true }).fill('Planner Request Price Guest')
    await form.getByLabel('Phone number').fill('9876543210')
    await form.getByRole('button', { name: 'Submit enquiry', exact: true }).click()
    await page.getByRole('heading', { name: 'Thank you for submitting your details.' }).waitFor()
    assert.match(enquiry.fields.placesToVisit, /hotel rate: Price on request/i)
    assert.match(enquiry.fields.placesToVisit, /breakfast: requested/i)
    assert.match(enquiry.fields.placesToVisit, /extra bed requested in each room/i)
    assert.match(enquiry.fields.planningNote, /needs a price quote/i)
    assert.doesNotMatch(JSON.stringify(enquiry.fields), /₹0/)
  } finally { await browser.close() }
})