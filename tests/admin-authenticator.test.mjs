import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chromium } from 'playwright'

const baseUrl = process.env.AVELOF_ACTIVITY_TEST_URL || 'http://localhost:8791'

test('admin authenticator step keeps the dashboard private until verification and allows retry and back', async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
  let signedIn = false
  const attempts = []
  try {
    await page.route('**/api/enquiry-access**', (route) => {
      const request = route.request()
      if (request.method() === 'GET') return route.fulfill({
        status: signedIn ? 200 : 401,
        json: signedIn ? { enquiries: [], total: 0, page: 1, pageSize: 25 } : { error: 'Please sign in.' },
      })
      const body = request.postDataJSON()
      if (body.action === 'logout') { signedIn = false; return route.fulfill({ json: { signedOut: true } }) }
      attempts.push(body)
      if (!body.authenticatorCode) return route.fulfill({ json: { requiresAuthenticator: true } })
      if (body.authenticatorCode !== '123456') return route.fulfill({ status: 401, json: { error: 'Invalid or expired authenticator code. Use the current code from your app.' } })
      signedIn = true
      return route.fulfill({ json: { signedIn: true } })
    })
    await page.route('**/api/push', (route) => route.fulfill({ json: { available: false, publicKey: null, subscriptionCount: 0 } }))
    await page.goto(`${baseUrl}/admin/panel`)
    const username = page.getByLabel('Username', { exact: true })
    assert.equal(await username.inputValue(), '')
    assert.equal(await username.getAttribute('placeholder'), null)
    assert.equal(await username.getAttribute('type'), 'text')
    assert.equal(await page.getByLabel('Business phone number').count(), 0)
    await username.fill('9876543210')
    await page.getByLabel('Password', { exact: true }).fill('Synthetic test passphrase')
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    await page.getByLabel('Authenticator code').waitFor()
    assert.equal(await page.getByRole('heading', { name: 'Enquiry dashboard' }).count(), 0)
    assert.equal(await page.locator('.admin-push-notifications').count(), 0)
    await page.getByLabel('Authenticator code').fill('111111')
    await page.getByRole('button', { name: 'Verify and sign in' }).click()
    await page.getByRole('alert').filter({ hasText: 'Invalid or expired authenticator code.' }).waitFor()
    assert.equal(await page.getByLabel('Authenticator code').inputValue(), '')
    await page.getByRole('button', { name: 'Back to password sign-in' }).click()
    assert.equal(await page.getByLabel('Password', { exact: true }).inputValue(), '')
    await page.getByLabel('Password', { exact: true }).fill('Synthetic test passphrase')
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    await page.getByLabel('Authenticator code').fill('123456')
    await page.getByRole('button', { name: 'Verify and sign in' }).click()
    await page.getByRole('heading', { name: 'Enquiry dashboard' }).waitFor()
    assert.equal(attempts.at(-1).authenticatorCode, '123456')
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 844 })
      const nav = page.getByRole('navigation', { name: 'Owner sections' })
      const topPositions = await nav.locator(':scope > *').evaluateAll((items) => items.map((item) => item.getBoundingClientRect().top))
      assert.ok(topPositions.every((top) => Math.abs(top - topPositions[0]) < 1), `navigation remains on one line at ${width}px`)
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
    }
    await page.getByRole('button', { name: 'Sign out', exact: true }).click()
    await page.getByLabel('Password', { exact: true }).waitFor()
    assert.equal(await page.getByLabel('Password', { exact: true }).inputValue(), '')
    assert.equal(await page.getByLabel('Authenticator code').count(), 0)
  } finally { await browser.close() }
})

test('password-only login remains compatible until authenticator enrollment', async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  const page = await browser.newPage()
  let signedIn = false
  try {
    await page.route('**/api/enquiry-access**', (route) => {
      if (route.request().method() === 'POST') { signedIn = true; return route.fulfill({ json: { signedIn: true } }) }
      return route.fulfill({ status: signedIn ? 200 : 401, json: signedIn
        ? { enquiries: [], total: 0, page: 1, pageSize: 25 } : { error: 'Please sign in.' } })
    })
    await page.route('**/api/push', (route) => route.fulfill({ json: { available: false, publicKey: null, subscriptionCount: 0 } }))
    await page.goto(`${baseUrl}/admin/panel`)
    await page.getByLabel('Username', { exact: true }).fill('9876543210')
    await page.getByLabel('Password', { exact: true }).fill('Synthetic test passphrase')
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    await page.getByRole('heading', { name: 'Enquiry dashboard' }).waitFor()
    assert.equal(await page.getByLabel('Authenticator code').count(), 0)
  } finally { await browser.close() }
})

test('admin sections keep the same single-row order while navigating', async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  const page = await browser.newPage({ viewport: { width: 320, height: 844 } })
  const sections = ['Enquiries', 'Guests', 'Bookings', 'Itineraries', 'Payments', 'Reviews', 'Hotels', 'Drivers', 'Businesses']
  const paths = ['/admin/panel', '/admin/panel/guests', '/admin/panel/bookings', '/admin/panel/itineraries', '/admin/panel/payments', '/admin/panel/reviews', '/admin/panel/hotels', '/admin/panel/drivers', '/admin/panel/businesses']
  const emptyList = { total: 0, page: 1, pageSize: 25 }
  await page.route('**/api/**', (route) => {
    const path = new URL(route.request().url()).pathname
    if (path === '/api/enquiry-access') return route.fulfill({ json: { ...emptyList, enquiries: [] } })
    if (path === '/api/guests') return route.fulfill({ json: { ...emptyList, guests: [] } })
    if (path === '/api/owner-bookings') return route.fulfill({ json: { ...emptyList, bookings: [], summary: { sales: 0, hotelCost: 0, cabCost: 0, extraCharges: 0, charges: 0, profit: 0 }, partners: { hotels: [], vehicles: [] } } })
    if (path === '/api/admin-session') return route.fulfill({ json: { authorized: true } })
    if (path === '/api/itineraries') return route.fulfill({ json: { authorized: true, storage: false } })
    if (path === '/api/reviews') return route.fulfill({ json: { ...emptyList, reviews: [], averageRating: null } })
    if (path === '/api/hotels') return route.fulfill({ json: { ...emptyList, hotels: [] } })
    if (path === '/api/drivers') return route.fulfill({ json: { ...emptyList, drivers: [] } })
    if (path === '/api/businesses') return route.fulfill({ json: { ...emptyList, businesses: [] } })
    if (path === '/api/pricing') return route.fulfill({ json: { discountPercent: 23, version: 1 } })
    if (path === '/api/push') return route.fulfill({ json: { available: false, publicKey: null, subscriptionCount: 0 } })
    return route.fulfill({ status: 404, json: { error: 'Not found' } })
  })
  try {
    await page.goto(`${baseUrl}${paths[0]}`)
    for (let index = 0; index < sections.length; index++) {
      const nav = page.getByRole('navigation', { name: 'Owner sections' })
      await nav.waitFor()
      await nav.locator('[aria-current="page"]').filter({ hasText: sections[index] }).waitFor()
      assert.deepEqual(await nav.locator(':scope > *').allTextContents(), sections)
      assert.equal(await nav.locator('[aria-current="page"]').innerText(), sections[index])
      assert.equal(new URL(page.url()).pathname, paths[index])
      for (const width of index < 2 ? [320, 390, 768, 1440] : [320]) {
        await page.setViewportSize({ width, height: 844 })
        const layout = await nav.evaluate((element) => ({
          width: element.getBoundingClientRect().width,
          tops: [...element.children].map((item) => item.getBoundingClientRect().top),
        }))
        assert.ok(layout.width <= width + 1, `navigation fits the viewport at ${width}px`)
        assert.ok(layout.tops.every((top) => Math.abs(top - layout.tops[0]) < 1), `navigation stays on one row at ${width}px`)
      }
      await page.setViewportSize({ width: 320, height: 844 })
      if (index + 1 < sections.length) {
        await nav.getByRole('link', { name: sections[index + 1], exact: true }).click()
        await page.waitForURL((url) => url.pathname === paths[index + 1])
      }
    }
    await page.getByRole('navigation', { name: 'Owner sections' }).getByRole('link', { name: 'Enquiries', exact: true }).click()
    await page.waitForURL((url) => url.pathname === paths[0])
    assert.equal(new URL(page.url()).pathname, paths[0])
  } finally { await browser.close() }
})
