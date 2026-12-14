import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chromium, webkit } from 'playwright'

const origin = process.env.AVELOF_TRIP_TEST_URL || 'http://127.0.0.1:8793'
const url = `${origin}/kashmir-trip-planner`
const place = (page, name) => page.locator('.wa-trip-place-card').filter({ has: page.locator('.wa-trip-place-card-name', { hasText: new RegExp(`^${name}$`) }) })
const message = async (page) => new URL(await page.getByRole('link', { name: 'Send your requirements on WhatsApp' }).getAttribute('href')).searchParams.get('text')

test('mobile date choices leave the adult controls visible on first load', async () => {
  const browser = await webkit.launch({ headless: true })
  const page = await browser.newPage({ isMobile: true, hasTouch: true })
  try {
    for (const [width, height] of [[320, 667], [360, 640], [375, 667], [390, 844]]) {
      await page.setViewportSize({ width, height })
      await page.goto(url)
      await page.getByRole('heading', { name: 'People', exact: true }).waitFor()
      const bounds = await page.evaluate(() => ({
        adult: document.querySelector('[aria-label="Adults count"]').getBoundingClientRect().toJSON(),
        months: [...document.querySelectorAll('.wa-trip-month')].map((element) => ({ box: element.getBoundingClientRect().toJSON(), scrollWidth: element.scrollWidth, clientWidth: element.clientWidth })),
        overflow: document.documentElement.scrollWidth > innerWidth,
      }))
      assert.ok(bounds.adult.bottom <= height, `Adult controls should fit at ${width}x${height}: ${bounds.adult.bottom}`)
      assert.equal(bounds.overflow, false)
      assert.equal(bounds.months.length, 6)
      const sectionFrames = await page.locator('.wa-trip-section').evaluateAll((sections) => sections.map((section) => {
        const style = getComputedStyle(section)
        return { borderTop: style.borderTopWidth, borderRight: style.borderRightWidth, borderBottom: style.borderBottomWidth, borderLeft: style.borderLeftWidth, radius: style.borderRadius, marginTop: style.marginTop, marginBottom: style.marginBottom }
      }))
      for (const frame of sectionFrames) {
        assert.deepEqual([frame.borderTop, frame.borderRight, frame.borderBottom, frame.borderLeft], ['1px', '1px', '1px', '1px'])
        assert.equal(frame.radius, '8px')
        assert.equal(frame.marginTop, frame.marginBottom)
      }
      const peopleGap = await page.locator('#trip-travellers').evaluate((heading) => heading.nextElementSibling.getBoundingClientRect().top - heading.getBoundingClientRect().bottom)
      assert.ok(peopleGap >= 12, `People controls should be spaced below the heading: ${peopleGap}px`)
      for (const month of bounds.months) {
        assert.ok(month.box.height >= 44 && month.box.width >= 44)
        assert.ok(month.scrollWidth <= month.clientWidth)
      }
      const travellerLayout = await page.locator('section[aria-labelledby="trip-travellers"]').evaluate((section) => ({
        height: section.getBoundingClientRect().height,
        buttons: [...section.querySelectorAll('.wa-trip-counter button')].map((button) => ({ width: button.getBoundingClientRect().width, height: button.getBoundingClientRect().height })),
      }))
      assert.equal(await page.locator('.wa-trip-traveller-icon[aria-hidden="true"] svg').count(), 2)
      assert.equal(await page.locator('#trip-travellers svg').count(), 1)
      assert.equal(await page.getByLabel('Children under 6 count').count(), 0)
      assert.ok(await page.getByText('Children below 5 years are complimentary.').isVisible())
      assert.ok(await page.getByText('5 to 14 years', { exact: true }).isVisible())
      assert.ok(travellerLayout.height <= 480, `Traveller section should be compact at ${width}px: ${travellerLayout.height}`)
      for (const button of travellerLayout.buttons) assert.ok(button.width >= 44 && button.height >= 44)
      assert.equal(await page.locator('.wa-trip-month-indicator').count(), 6)
      assert.equal(await page.locator('.wa-trip-month[aria-pressed="true"]').count(), 0)
      assert.equal(await page.locator('.wa-trip-intro, .wa-trip-date-instruction').count(), 0)
    }
  } finally { await browser.close() }
})

test('Plan in 30 Seconds opens the date section at the top after home navigation', async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
  try {
    await page.goto(origin)
    const planLink = page.locator('.home-shortcut-link').filter({ hasText: 'Plan in 30 Seconds' })
    await planLink.waitFor()
    assert.equal(await planLink.locator('svg.lucide-timer').count(), 1)
    assert.equal(await planLink.locator('.quick-plan-timer span').textContent(), '30')
    await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' }))
    assert.ok(await page.evaluate(() => window.scrollY > 0))
    await planLink.click()
    await page.getByRole('heading', { name: 'Dates', exact: true }).waitFor()
    assert.equal(await page.getByRole('link', { name: 'Send your requirements on WhatsApp' }).locator('svg[viewBox="0 0 16 16"]').count(), 1)
    await page.waitForFunction(() => window.scrollY === 0)
    assert.equal(new URL(page.url()).pathname, '/kashmir-trip-planner')
  } finally { await browser.close() }
})

test('one-page form validates required answers and sends a complete WhatsApp enquiry', async () => {
  const browser = await webkit.launch({ headless: true })
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  const apiRequests = []
  page.on('request', (request) => { if (new URL(request.url()).pathname.startsWith('/api/')) apiRequests.push(request.url()) })
  try {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto(url)
    await page.getByRole('heading', { name: 'Dates', exact: true }).waitFor()
    for (const heading of ['Dates', 'People', 'Places', 'Stay', 'Travel']) {
      assert.ok(await page.getByRole('heading', { name: heading, exact: true }).isVisible(), heading)
    }
    assert.equal(await page.getByRole('heading', { name: 'Review your requirements' }).count(), 0)
    assert.equal(await page.locator('#trip-dates svg').count(), 1)
    assert.equal(await page.locator('#trip-stays svg').count(), 1)
    assert.equal(await page.locator('#trip-vehicles svg').count(), 1)
    assert.equal(await page.getByRole('button', { name: 'Help me choose' }).locator('svg').count(), 1)
    assert.equal(await page.getByText(/Images are travel inspiration/).count(), 0)
    assert.equal(await page.getByText(/Photos are examples/).count(), 0)
    const budgetCard = page.locator('.wa-trip-style-budget')
    const premiumCard = page.locator('.wa-trip-style-premium')
    const luxuryCard = page.locator('.wa-trip-style-luxury')
    for (const card of [budgetCard, premiumCard, luxuryCard]) assert.equal(await card.locator('.wa-trip-stay-title svg').count(), 1)
    for (const card of [budgetCard, premiumCard, luxuryCard]) assert.equal(await card.evaluate((element) => getComputedStyle(element).backgroundColor), 'rgb(255, 254, 250)')
    const budgetHeight = await budgetCard.boundingBox().then((box) => box.height)
    const premiumHeight = await premiumCard.boundingBox().then((box) => box.height)
    const luxuryHeight = await luxuryCard.boundingBox().then((box) => box.height)
    assert.ok(budgetHeight < luxuryHeight)
    assert.ok(premiumHeight < luxuryHeight)
    assert.equal(await premiumCard.locator('.wa-trip-badge').evaluate((badge) => getComputedStyle(badge).backgroundColor), 'rgb(53, 99, 68)')
    assert.equal(await luxuryCard.locator('.wa-trip-badge').count(), 0)
    assert.deepEqual(await page.locator('.wa-trip-stays .wa-trip-features').evaluateAll((lists) => lists.map((list) => [...list.querySelectorAll(':scope > span > span')].map((feature) => feature.textContent.trim()))), [
      ['Simple rooms', 'Core comforts', 'Value rates', 'Local base'],
      ['Restful rooms', 'Modern extras', 'Refined style', 'Smart value'],
      ['Elevated comfort', 'Spacious suites', 'Premium amenities', 'Memorable stays'],
    ])
    const overflowingFeatures = await page.locator('.wa-trip-stays .wa-trip-features > span > span').evaluateAll((features) => features.filter((feature) => feature.scrollWidth > feature.clientWidth).map((feature) => ({ text: feature.textContent.trim(), width: feature.clientWidth, scrollWidth: feature.scrollWidth })))
    assert.deepEqual(overflowingFeatures, [])
    assert.equal(await page.getByLabel(/Anything else/).count(), 0)
    assert.equal(await page.getByText('Reference photos only. Vehicle, seating and luggage capacity are subject to confirmation.').count(), 0)
    assert.equal(await page.getByText('Vehicle photo credits').count(), 0)
    assert.equal(await page.locator('section[aria-labelledby="trip-vehicles"] details').count(), 0)
    await page.locator('footer').getByText('Image credits').tap()
    assert.ok(await page.locator('footer').getByRole('link', { name: 'MikeSense80' }).isVisible())
    assert.ok(await page.locator('footer').getByRole('link', { name: 'CC BY 2.0' }).isVisible())
    assert.equal(await page.locator('.wa-trip-welcome-photo').count(), 0)
    assert.equal(await page.getByText(/activities/i).count(), 0)
    assert.equal(await page.locator('.wa-trip-month').count(), 6)
    assert.equal(await page.getByRole('button', { name: /days \/ .*nights/, exact: true }).count(), 0)
    assert.equal(await page.locator('.wa-trip-intro, .wa-trip-date-instruction').count(), 0)
    const pickup = page.getByRole('group', { name: 'Pick-up city' })
    assert.deepEqual(await pickup.getByRole('button').allTextContents(), ['Jammu / Katra', 'Srinagar'])
    assert.equal(await pickup.getByRole('button', { name: 'Srinagar', exact: true }).getAttribute('aria-pressed'), 'true')
    const dropoff = page.getByRole('group', { name: 'Drop-off city' })
    assert.deepEqual(await dropoff.getByRole('button').allTextContents(), ['Jammu / Katra', 'Srinagar'])
    assert.equal(await dropoff.getByRole('button', { name: 'Srinagar', exact: true }).getAttribute('aria-pressed'), 'true')
    assert.equal(await pickup.locator('.wa-trip-city-label svg').count(), 1)
    assert.equal(await dropoff.locator('.wa-trip-city-label svg').count(), 1)
    assert.equal(await pickup.locator('.wa-trip-city-options button svg').count(), 2)
    assert.equal(await dropoff.locator('.wa-trip-city-options button svg').count(), 2)
    const send = page.getByRole('link', { name: 'Send your requirements on WhatsApp' })
    assert.equal(await pickup.getByRole('button', { name: 'Srinagar', exact: true }).getAttribute('aria-pressed'), 'true')
    await send.tap()
    assert.match(await page.getByRole('alert').innerText(), /choose a month/)
    await page.waitForFunction(() => document.activeElement?.closest('section')?.getAttribute('aria-labelledby') === 'trip-dates')
    const month = await page.locator('.wa-trip-month').first().getAttribute('aria-label')
    await page.locator('.wa-trip-month').first().tap()
    assert.equal(await page.locator('.wa-trip-month').first().getAttribute('aria-pressed'), 'true')
    assert.equal(await page.locator('.wa-trip-month.selected .wa-trip-month-indicator svg').count(), 1)
    const travellerHeading = page.getByRole('heading', { name: 'People', exact: true })
    const headingBox = await travellerHeading.boundingBox()
    const headerBox = await page.locator('.site-header').boundingBox()
    assert.ok(headingBox.y >= headerBox.height && headingBox.y < 200)
    assert.equal(await place(page, 'Srinagar').getAttribute('aria-pressed'), 'true')
    await place(page, 'Srinagar').tap()
    await send.tap()
    assert.match(await page.getByRole('alert').innerText(), /choose a stay/)
    await page.waitForFunction(() => document.activeElement?.closest('section')?.getAttribute('aria-labelledby') === 'trip-stays')
    await place(page, 'Srinagar').tap()
    await place(page, 'Gulmarg').tap()
    await send.tap()
    assert.match(await page.getByRole('alert').innerText(), /choose a stay/)
    await page.getByRole('button', { name: /Premium Enhanced comfort/ }).tap()
    await pickup.getByRole('button', { name: 'Jammu / Katra', exact: true }).tap()
    await dropoff.getByRole('button', { name: 'Jammu / Katra', exact: true }).tap()
    assert.equal(await dropoff.getByRole('button', { name: 'Jammu / Katra', exact: true }).getAttribute('aria-pressed'), 'true')
    await dropoff.getByRole('button', { name: 'Srinagar', exact: true }).tap()
    await page.getByRole('button', { name: 'Add Children', exact: true }).tap()
    await page.getByRole('button', { name: 'Add Children', exact: true }).tap()
    assert.ok(await page.getByRole('button', { name: /Maruti Suzuki Ertiga/ }).isVisible())
    await page.getByRole('button', { name: /Maruti Suzuki Ertiga/ }).tap()
    assert.ok(await page.getByLabel(/chain vehicles or local union cabs in Gulmarg/).isChecked())
    const text = await message(page)
    assert.equal(text, [
      'Hello AVELOF!',
      '',
      'These are my requirements:',
      `Dates: ${month}`,
      'Travellers: 2 adult(s) (15+), 2 child(ren) (5–14)',
      'Places: Srinagar, Gulmarg',
      'Pick-up: Jammu / Katra',
      'Drop-off: Srinagar',
      'Stay: Premium',
      'Vehicle: Maruti Suzuki Ertiga',
      'Local cabs: Ask about chain vehicles or local union cabs in Gulmarg',
    ].join('\n'))
    assert.equal(await page.locator('section[aria-labelledby="trip-cabs"]').evaluate((section) => section.nextElementSibling.id), 'trip-send')
    assert.deepEqual(apiRequests, [])
    for (const width of [320, 375, 390, 430, 768, 1024]) {
      await page.setViewportSize({ width, height: 844 })
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
      const cards = await page.locator('.wa-trip-vehicle').evaluateAll((vehicles) => vehicles.map((vehicle) => {
        const image = vehicle.querySelector('img')
        const body = vehicle.querySelector('.wa-trip-stay-body')
        const card = vehicle.getBoundingClientRect()
        const photo = image.getBoundingClientRect()
        const text = body.getBoundingClientRect()
        return { cardHeight: card.height, photoHeight: photo.height, photoRight: photo.right, textLeft: text.left, textRight: text.right, cardRight: card.right, fit: getComputedStyle(image).objectFit, loaded: image.complete && image.naturalWidth > 0 }
      }))
      assert.ok(cards.length > 0)
      for (const card of cards) {
        assert.ok(card.loaded)
        assert.equal(card.fit, 'contain')
        assert.ok(card.photoRight <= card.textLeft && card.textRight <= card.cardRight)
        assert.ok(card.cardHeight <= card.photoHeight + 26, `Vehicle card should be compact at ${width}px: ${card.cardHeight}px`)
      }
    }
    const innova = page.getByRole('button', { name: /^Toyota Innova MPV Up to/ })
    const crysta = page.getByRole('button', { name: /^Toyota Innova Crysta Premium MPV Up to/ })
    assert.equal(await innova.locator('img').getAttribute('src'), '/images/vehicles/innova-crysta.jpg')
    assert.equal(await crysta.locator('img').getAttribute('src'), '/images/vehicles/innova.jpg')
    assert.equal(await page.locator('.wa-trip-vehicle').getByText(/Luggage/).count(), 0)
    assert.match(await page.locator('footer details').innerText(), /Toyota Innova: Premnath Kudva/)
    assert.match(await page.locator('footer details').innerText(), /Toyota Innova Crysta: Two hundred percent/)
  } finally { await browser.close() }
})

test('duration tiles follow place count and add extra time for Gurez', async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
  try {
    await page.goto(url)
    await page.locator('.wa-trip-month').first().click()
    for (const name of ['Gulmarg', 'Pahalgam', 'Sonamarg']) await place(page, name).click()
    assert.equal(await page.locator('#trip-length').count(), 0)
    await page.getByRole('button', { name: /Premium Enhanced comfort/ }).click()
    assert.equal(await page.locator('.wa-trip-duration-choice[aria-pressed]').count(), 2)
    for (const choice of await page.locator('.wa-trip-duration-choice[aria-pressed]').all()) assert.equal(await choice.locator('.wa-trip-duration-values svg').count(), 2)
    assert.match(await page.locator('.wa-trip-duration-choice[aria-pressed="true"]').innerText(), /6 days\s+5 nights\s+Preferred/)
    assert.ok((await message(page)).includes('Duration: 6 days / 5 nights'))
    await page.getByRole('button', { name: 'More places' }).click()
    await place(page, 'Gurez Valley').click()
    assert.match(await page.locator('.wa-trip-duration-choice[role="status"]').innerText(), /9 days\s+8 nights/)
    assert.ok((await message(page)).includes('Duration: 9 days / 8 nights'))
    await place(page, 'Gurez Valley').click()
    await place(page, 'Yusmarg').click()
    assert.match(await page.locator('.wa-trip-duration-choice[role="status"]').innerText(), /7 days\s+6 nights/)
    assert.ok((await message(page)).includes('Duration: 7 days / 6 nights'))
    await place(page, 'Manasbal Lake').click()
    assert.match(await page.locator('.wa-trip-duration-choice[role="status"]').innerText(), /8 days\s+7 nights/)
    assert.ok((await message(page)).includes('Duration: 8 days / 7 nights'))
  } finally { await browser.close() }
})

test('exact dates must be valid and can be replaced by a month', async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  const page = await browser.newPage()
  try {
    await page.clock.setFixedTime(new Date('2026-12-12T12:00:00'))
    await page.goto(url)
    await page.getByRole('button', { name: /I have exact dates/ }).click()
    await page.getByLabel('Arrival date').fill('2027-06-05')
    await page.getByLabel('Departure date').fill('2027-06-04')
    await page.getByRole('button', { name: /Premium Enhanced comfort/ }).click()
    await page.getByRole('link', { name: 'Send your requirements on WhatsApp' }).click()
    assert.match(await page.getByRole('alert').innerText(), /valid arrival and departure/)
    await page.getByLabel('Departure date').fill('2027-06-10')
    assert.ok((await message(page)).includes('Dates: 2027-06-05 to 2027-06-10'))
    await page.getByRole('button', { name: 'January 2027' }).click()
    assert.ok((await message(page)).includes('Dates: January 2027'))
    assert.ok(!(await message(page)).includes('2027-06-05'))
  } finally { await browser.close() }
})

test('all three stay choices allow an enquiry without places or local cabs', async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  const page = await browser.newPage()
  try {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto(url)
    await page.locator('.wa-trip-month').first().click()
    await place(page, 'Srinagar').click()
    const send = page.getByRole('link', { name: 'Send your requirements on WhatsApp' })
    assert.equal(await send.getAttribute('href'), '#trip-send')
    await send.click()
    assert.match(await page.getByRole('alert').innerText(), /choose a stay/)
    for (const [selector, name, styleId] of [['Budget-friendly Comfort for less', 'Budget-friendly', 'budget'], ['Premium Enhanced comfort', 'Premium', 'premium'], ['Luxury Exceptional comfort', 'Luxury', 'luxury']]) {
      await page.getByRole('button', { name: new RegExp(selector) }).click()
      const stayCard = page.locator(`.wa-trip-style-${styleId}`)
      assert.equal(await stayCard.getAttribute('aria-pressed'), 'true')
      assert.equal(await stayCard.evaluate((card) => getComputedStyle(card).backgroundColor), 'rgb(237, 244, 235)')
      if (styleId === 'luxury') {
        const overlap = await stayCard.evaluate((card) => {
          const marker = card.querySelector('.wa-trip-radio').getBoundingClientRect()
          return [...card.querySelector('.wa-trip-stay-body').children].some((child) => {
            const text = child.getBoundingClientRect()
            const overlapsVertically = text.top < marker.bottom && text.bottom > marker.top
            return overlapsVertically && text.right > marker.left
          })
        })
        assert.equal(overlap, false)
      }
      const text = await message(page)
      assert.doesNotMatch(text, /Places:/)
      assert.match(text, new RegExp(`Stay: ${name}`))
      assert.doesNotMatch(text, /Duration:/)
      assert.match(text, /Pick-up: Srinagar/)
      assert.match(text, /Drop-off: Srinagar/)
      assert.match(text, /2 adult\(s\) \(15\+\)/)
      assert.doesNotMatch(text, /Vehicle:|child\(ren\)/)
      assert.doesNotMatch(text, /Local cabs/)
      assert.equal(await send.getAttribute('target'), '_blank')
    }
    assert.equal(await page.locator('section[aria-labelledby="trip-vehicles"]').evaluate((section) => section.nextElementSibling.id), 'trip-send')
    await place(page, 'Pahalgam').click()
    assert.match(await message(page), /Local cabs: Add a local union cab in Pahalgam/)
    await page.getByLabel(/local union cab in Pahalgam/).uncheck()
    assert.doesNotMatch(await message(page), /Local cabs:/)
    await page.getByRole('button', { name: 'Help me choose' }).click()
    assert.match(await message(page), /Vehicle: Help me choose/)
  } finally { await browser.close() }
})

test('place selection retains expanded choices and clears inapplicable local cabs', async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
  try {
    await page.goto(url)
    await page.locator('.wa-trip-month').first().click()
    await page.getByRole('button', { name: /Premium Enhanced comfort/ }).click()
    assert.equal(await page.getByRole('heading', { name: 'Rides', exact: true }).count(), 0)
    assert.deepEqual(await page.locator('.wa-trip-place-card-name').allTextContents(), ['Srinagar', 'Gulmarg', 'Pahalgam', 'Sonamarg'])
    await place(page, 'Gulmarg').click()
    assert.ok(await page.getByLabel(/chain vehicles or local union cabs in Gulmarg/).isChecked())
    await place(page, 'Sonamarg').click()
    assert.ok(await page.getByLabel(/chain vehicles or local union cabs in Gulmarg and Sonamarg/).isChecked())
    await place(page, 'Gulmarg').click()
    await place(page, 'Sonamarg').click()
    assert.equal(await page.getByRole('heading', { name: 'Rides', exact: true }).count(), 0)
    await place(page, 'Pahalgam').click()
    assert.ok(await page.getByLabel(/local union cab in Pahalgam/).isChecked())
    await page.getByRole('button', { name: 'More places' }).click()
    const photos = await page.locator('.wa-trip-place-card img').evaluateAll((images) => images.map((image) => image.getAttribute('src')))
    assert.equal(photos.length, 12)
    assert.equal(new Set(photos).size, photos.length)
    assert.equal(await place(page, 'Pahalgam').locator('img').getAttribute('src'), '/images/destinations/homepage-background.jpg')
    assert.equal(await place(page, 'Yusmarg').locator('img').getAttribute('src'), '/images/destinations/kashmir-valley-river.jpg')
    assert.equal(await place(page, 'Wular Lake').locator('img').getAttribute('src'), '/images/destinations/srinagar-preview.webp')
    assert.equal(await place(page, 'Manasbal Lake').locator('img').getAttribute('src'), '/images/destinations/manasbal-lake.jpg')
    assert.ok(await page.getByText('Manasbal Lake photo:', { exact: false }).isVisible())
    await place(page, 'Yusmarg').click()
    await page.getByRole('button', { name: 'Show fewer places' }).click()
    assert.match(await page.locator('.wa-trip-selection').innerText(), /Yusmarg/)
    assert.match(await message(page), /Yusmarg/)
    assert.doesNotMatch(await message(page), /Gulmarg/)
  } finally { await browser.close() }
})

test('local rides are preselected, can be declined, and follow eligible places', async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  const page = await browser.newPage()
  try {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto(url)
    await page.locator('.wa-trip-month').first().click()
    await page.getByRole('button', { name: /Premium Enhanced comfort/ }).click()
    await place(page, 'Pahalgam').click()
    await place(page, 'Gulmarg').click()
    const pahalgamCab = page.getByLabel(/local union cab in Pahalgam/)
    const snowCab = page.getByLabel(/chain vehicles or local union cabs in Gulmarg/)
    assert.ok(await pahalgamCab.isChecked())
    assert.ok(await snowCab.isChecked())
    assert.match(await message(page), /Local cabs: Add a local union cab in Pahalgam; Ask about chain vehicles or local union cabs in Gulmarg/)
    await snowCab.uncheck()
    assert.doesNotMatch(await message(page), /chain vehicles/)
    await place(page, 'Sonamarg').click()
    const combinedSnowCab = page.getByLabel(/chain vehicles or local union cabs in Gulmarg and Sonamarg/)
    assert.equal(await combinedSnowCab.isChecked(), false)
    assert.ok(await pahalgamCab.isChecked())
    await place(page, 'Gulmarg').click()
    await place(page, 'Sonamarg').click()
    assert.equal(await page.getByLabel(/chain vehicles or local union cabs/).count(), 0)
    assert.match(await message(page), /Local cabs: Add a local union cab in Pahalgam/)
    await place(page, 'Sonamarg').click()
    const sonamargCab = page.getByLabel(/chain vehicles or local union cabs in Sonamarg/)
    assert.equal(await sonamargCab.isChecked(), false)
    await sonamargCab.check()
    assert.match(await message(page), /chain vehicles or local union cabs in Sonamarg/)
    await pahalgamCab.uncheck()
    await sonamargCab.uncheck()
    assert.doesNotMatch(await message(page), /Local cabs:/)
    assert.equal(await page.getByRole('link', { name: 'Send your requirements on WhatsApp' }).getAttribute('target'), '_blank')
  } finally { await browser.close() }
})

test('changing travellers clears a vehicle that no longer fits', async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  const page = await browser.newPage()
  try {
    await page.goto(url)
    await page.getByRole('button', { name: /Comfort Sedan/ }).click()
      await page.getByRole('button', { name: 'Add Children' }).click()
    assert.equal(await page.getByRole('button', { name: /Comfort Sedan/ }).getAttribute('aria-pressed'), 'true')
    await page.getByRole('button', { name: 'Add Children' }).click()
    assert.equal(await page.getByRole('button', { name: /Comfort Sedan/ }).count(), 0)
    assert.equal(await page.getByRole('button', { name: 'Help me choose' }).getAttribute('aria-pressed'), 'false')
    assert.deepEqual(await page.locator('.wa-trip-vehicle strong').allTextContents(), ['Maruti Suzuki Ertiga', 'Toyota Innova', 'Toyota Innova Crysta'])
    assert.ok(await page.getByText('Children below 5 years are complimentary.').isVisible())
  } finally { await browser.close() }
})

test('larger-group vehicles retain compact uncropped cards on small screens', async () => {
  const browser = await webkit.launch({ headless: true })
  const page = await browser.newPage({ viewport: { width: 320, height: 667 }, isMobile: true, hasTouch: true })
  try {
    await page.goto(url)
    const addAdults = page.getByRole('button', { name: 'Add Adults' })
    for (const [extra, expected] of [[5, 'Force Urbania'], [6, 'Bus 26-seater']]) {
      for (let i = 0; i < extra; i++) await addAdults.tap()
      assert.ok(await page.getByRole('button', { name: new RegExp(expected) }).isVisible())
      const cards = await page.locator('.wa-trip-vehicle').evaluateAll((vehicles) => vehicles.map((vehicle) => {
        const image = vehicle.querySelector('img')
        return {
          height: vehicle.getBoundingClientRect().height,
          fit: getComputedStyle(image).objectFit,
          loaded: image.complete && image.naturalWidth > 0,
          photoRight: image.getBoundingClientRect().right,
          textLeft: vehicle.querySelector('.wa-trip-stay-body').getBoundingClientRect().left,
        }
      }))
      for (const card of cards) {
        assert.ok(card.loaded)
        assert.equal(card.fit, 'contain')
        assert.ok(card.height <= 130, `Vehicle card should remain compact: ${card.height}px`)
        assert.ok(card.photoRight <= card.textLeft)
      }
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
    }
  } finally { await browser.close() }
})

test('traveller counts respect minimum and maximum group size', async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  const page = await browser.newPage()
  try {
    await page.goto(url)
    const removeAdults = page.getByRole('button', { name: 'Remove Adults' })
    await removeAdults.click()
    assert.ok(await removeAdults.isDisabled())
    const addAdults = page.getByRole('button', { name: 'Add Adults' })
    await addAdults.evaluate((button) => { for (let i = 0; i < 100; i++) button.click() })
    await page.getByLabel('Adults total').getByText('100').waitFor()
    for (const label of ['Add Adults', 'Add Children']) assert.ok(await page.getByRole('button', { name: label, exact: true }).isDisabled())
    assert.ok(await page.getByText('Your group may need multiple vehicles.', { exact: false }).isVisible())
    await removeAdults.click()
    assert.ok(await addAdults.isEnabled())
  } finally { await browser.close() }
})

test('mobile header shares navigation and theme without the offer banner', async () => {
  const browser = await webkit.launch({ headless: true })
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  try {
    await page.goto(url)
    await page.getByRole('button', { name: 'Open menu' }).tap()
    assert.ok(await page.getByRole('link', { name: 'Tour Packages', exact: true }).isVisible())
    await page.getByRole('button', { name: 'Close menu' }).tap()
    assert.equal(await page.getByRole('button', { name: 'Open menu' }).getAttribute('aria-expanded'), 'false')
    await page.getByRole('switch', { name: 'Dark mode' }).tap()
    assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark')
    await page.reload()
    await page.getByRole('switch', { name: 'Dark mode', checked: true }).waitFor()
    assert.equal(await page.getByRole('region', { name: 'Travel offers' }).count(), 0)
  } finally { await browser.close() }
})

test('single choices advance while travellers and places remain under guest control', async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  const page = await browser.newPage()
  try {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.clock.install({ time: new Date('2026-12-12T12:00:00') })
    await page.addInitScript(() => {
      window.tripScrolls = []
      const original = Element.prototype.scrollIntoView
      Element.prototype.scrollIntoView = function (options) {
        window.tripScrolls.push({ id: this.id, behavior: options?.behavior })
        return original.call(this, options)
      }
    })
    await page.goto(url)
    await page.locator('.wa-trip-month').first().waitFor()
    assert.equal(await page.locator('.site-header .brand-logo').getAttribute('src'), '/app-icon-512.png?v=chinar-1')
    assert.ok(await page.getByText('BEYOND EXPECTATIONS').isVisible())
    assert.equal(await page.locator('.offer-banner').count(), 0)
    assert.equal(await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Tour Packages' }).count(), 1)
    await page.locator('.wa-trip-month').first().click()
    assert.deepEqual(await page.evaluate(() => window.tripScrolls), [{ id: 'trip-travellers', behavior: 'instant' }])
    await page.getByRole('button', { name: 'Add Adults' }).click()
    await place(page, 'Gulmarg').click()
    assert.equal(await page.evaluate(() => window.tripScrolls.length), 1)
    await page.getByRole('button', { name: /Premium Enhanced comfort/ }).click()
    await page.getByRole('button', { name: /Toyota Innova MPV Up to/ }).click()
    assert.deepEqual(await page.evaluate(() => window.tripScrolls.map((entry) => entry.id)), ['trip-travellers', 'trip-vehicles', 'trip-cabs'])
    await place(page, 'Gulmarg').click()
    await page.getByRole('button', { name: 'Help me choose' }).click()
    assert.equal(await page.evaluate(() => window.tripScrolls.at(-1).id), 'trip-send')
    await page.getByRole('button', { name: /I have exact dates/ }).click()
    await page.getByLabel('Arrival date').fill('2027-06-05')
    const scrollCount = await page.evaluate(() => window.tripScrolls.length)
    await page.getByLabel('Departure date').fill('2027-06-04')
    assert.equal(await page.evaluate(() => window.tripScrolls.length), scrollCount)
    await page.getByLabel('Departure date').fill('2027-06-10')
    assert.equal(await page.evaluate(() => window.tripScrolls.at(-1).id), 'trip-travellers')
    await page.clock.runFor(120_000)
    assert.equal(await page.getByRole('link', { name: 'Chat with us on WhatsApp' }).count(), 0)
  } finally { await browser.close() }
})
