import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chromium } from 'playwright'
import { selectFeaturedHotels } from '../src/services/featuredHotels.ts'

const hotel = (id, location, category = 'Classic - 3-star', price = 1000) => ({ id, location, category, price })

test('featured stays pick one stay per location from any category, using the random draw', () => {
  const hotels = [
    hotel('srinagar-classic', 'Srinagar'),
    hotel('srinagar-luxury', 'Srinagar', 'Luxury - 5-star', 6000),
    hotel('pahalgam-premium', 'Pahalgam', 'Premium', 2000),
    hotel('sonamarg-classic', 'Sonmarg'),
    hotel('yusmarg', 'Yusmarg', 'Premium', 2600),
  ]
  const before = [...hotels]
  assert.deepEqual(selectFeaturedHotels(hotels, () => 0).map(({ id }) => id), ['pahalgam-premium', 'srinagar-classic', 'sonamarg-classic'])
  assert.deepEqual(selectFeaturedHotels(hotels, () => 0.99).map(({ id }) => id), ['pahalgam-premium', 'srinagar-luxury', 'sonamarg-classic'])
  assert.deepEqual(hotels, before, 'Selection does not mutate directory order')
})

test('featured stays rotate randomly on each load and only fill locations with stays', () => {
  assert.deepEqual(selectFeaturedHotels([]), [])
  assert.deepEqual(selectFeaturedHotels([hotel('yusmarg', 'Yusmarg', 'Premium', 2600)]), [])
  assert.deepEqual(selectFeaturedHotels([hotel('spaced', ' srinagar ')]).map(({ id }) => id), ['spaced'])
  const picks = new Set(Array.from({ length: 60 }, () => selectFeaturedHotels([hotel('a', 'Srinagar'), hotel('b', 'Srinagar')])[0].id))
  assert.equal(picks.size, 2)
})

test('Stays offers load every public page, show one random stay per location and keep prices/photos/links in sync', async () => {
  const origin = process.env.AVELOF_HOTEL_TEST_URL || 'http://127.0.0.1:8792'
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  const page = await browser.newPage({ reducedMotion: 'reduce' })
  const listing = (index, location, category, price) => {
    const id = `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`
    return {
      id, hotelId: `AVELOF_HTL_${10000 + index}SRG`, name: `Stay ${index}`, location, category,
      description: 'A registered stay with comfortable rooms for travellers.', price,
      originalPrice: price * 2, discountPercent: 50, roomTypes: ['Standard (6 rooms)'],
      roomRates: [{ roomType: 'Standard', count: 6, price, originalPrice: price * 2 }],
      totalRooms: 6, mealPlan: 'Room only', heating: 'Centralised heating', amenities: ['Wi-Fi'],
      highlights: ['Near the market'], checkIn: '14:00', checkOut: '11:00',
      photos: [`/api/hotel-images/${id}/0`],
    }
  }
  const hotels = [
    listing(1, 'Srinagar', 'Premium', 500),
    listing(2, 'Srinagar', 'Luxury', 6000),
    listing(3, 'Pahalgam', 'Premium Plus', 4000),
    listing(4, 'Sonamarg', 'Premium', 2000),
    ...Array.from({ length: 21 }, (_, index) => listing(index + 5, 'Gulmarg', 'Deluxe', 100)),
    listing(26, 'Srinagar', 'Luxury', 3000),
    listing(27, 'Pahalgam', 'Premium Plus', 2500),
  ]
  const requestedPages = []
  let state = 'available'
  await page.route('**/api/pricing', (route) => route.fulfill({ json: { discountPercent: 23, version: 1 } }))
  await page.route('**/api/hotels*', (route) => {
    const url = new URL(route.request().url())
    assert.equal(url.searchParams.has('id'), false, 'Offers no longer request a hardcoded hotel')
    assert.equal(url.searchParams.get('region'), 'Kashmir')
    const currentPage = Number(url.searchParams.get('page'))
    requestedPages.push(currentPage)
    if (state === 'error') return route.fulfill({ status: 503, json: { error: 'Stays unavailable. Please retry.' } })
    const available = state === 'empty' ? [] : hotels
    return route.fulfill({ json: { hotels: available.slice((currentPage - 1) * 25, currentPage * 25), total: available.length, page: currentPage, pageSize: 25 } })
  })
  await page.route('**/api/hotel-images/**', (route) => route.fulfill({
    contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"/>',
  }))
  try {
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      await page.goto(origin)
      const slides = page.locator('.offer-tile').filter({ has: page.locator('.offer-tile-copy > strong', { hasText: /^Hotels/ }) })
      await slides.first().waitFor()
      assert.equal(await slides.count(), 4)
      for (const index of [0, 1, 2, 3]) {
        const slide = slides.nth(index)
        const location = (await slide.locator('.offer-tile-copy > strong').innerText()).replace('Hotels · ', '')
        const href = await slide.getByRole('link').getAttribute('href')
        const stay = hotels.find((candidate) => href === `/hotels/${candidate.id}`)
        assert.ok(stay, 'Slide links to a registered stay')
        assert.equal(stay.location, location, 'Random pick stays within the slide location')
        assert.equal(await slide.locator('.offer-payable b').innerText(), `₹${stay.price.toLocaleString('en-IN')}`)
        assert.equal(await slide.locator('s').innerText(), `₹${stay.originalPrice.toLocaleString('en-IN')}`)
        assert.equal(await slide.locator('img').getAttribute('src'), stay.photos[0])
        const button = page.getByRole('button', { name: `Show Hotels · ${location} offer`, exact: true })
        await button.click()
        await page.waitForFunction((title) => [...document.querySelectorAll('.offer-dot')].some((dot) => dot.title === title && dot.getAttribute('aria-current') === 'true'), `Hotels · ${location}`)
        assert.equal(await slide.getByRole('link').getAttribute('tabindex'), '0')
      }
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
      assert.equal(await page.locator('.offer-tile-cabs').count(), 1)
    }
    assert.ok(requestedPages.includes(2), 'Lower-priced winners on later pages are considered')
    state = 'error'
    await page.reload()
    const banner = page.locator('.offer-banner')
    await banner.getByRole('alert').filter({ hasText: 'Stays unavailable. Please retry.' }).waitFor()
    state = 'available'
    await banner.getByRole('button', { name: 'Retry hotel offer' }).click()
    await banner.locator('.offer-tile-hotel').first().waitFor()
    state = 'empty'
    await page.reload()
    await banner.getByRole('status').filter({ hasText: 'No approved stays are currently listed.' }).waitFor()
    assert.equal(await banner.getByText(/Stay \d/).count(), 0)
    assert.equal(await banner.getByRole('link', { name: 'Explore Hotels', exact: true }).getAttribute('href'), '/hotels')
  } finally { await browser.close() }
})
