import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chromium } from 'playwright'
import { rentalCars } from '../src/data/catalog.ts'
import { business } from '../src/config.ts'

const origin = process.env.AVELOF_HOTEL_TEST_URL || 'http://127.0.0.1:8792'
const property = (id, name, category) => ({
  id, hotelId: `AVELOF_HTL_${category === 'Premium' ? '10001' : '10002'}SMG`, name,
  location: 'Sonamarg', category, description: 'Comfortable property for a relaxing Kashmir holiday.',
  price: 2000, roomRates: [{ roomType: 'Family', count: 2, price: 2000 }], roomTypes: ['Family (2 rooms)'],
  totalRooms: 2, mealPlan: 'Room only', heating: 'Room heaters', amenities: ['Wi-Fi'], highlights: ['Near the market'],
  checkIn: '14:00', checkOut: '11:00', breakfastPrice: 200, dinnerPrice: 400, extraBedPrice: 800, photos: [`/api/hotel-images/${id}/0`],
})
const hotels = [
  property('00000000-0000-4000-8000-000000000001', 'Sonamarg Premium Stay', 'Premium'),
  property('00000000-0000-4000-8000-000000000002', 'Sonamarg Deluxe Stay', 'Deluxe'),
]
async function setup(page, authorized = true) {
  await page.route('**/api/itinerary-payment', route => route.fulfill({ json: { accountName: 'Test Owner', bankName: 'Test Bank', accountNumber: '123456789012', ifsc: 'TEST0123456', upiId: 'test@example' } }))
  let receiptSequence = 1051
  await page.route('**/api/receipt-sequence', route => route.fulfill({ json: { sequence: route.request().method() === 'POST' ? ++receiptSequence : receiptSequence + 1 } }))
  await page.route('**/api/pricing*', route => route.fulfill({ json: { discountPercent: 23, version: 1 } }))
  await page.route('**/api/hotels*', route => route.fulfill({ json: {
    hotels: new URL(route.request().url()).searchParams.get('region') === 'Jammu' ? [] : hotels,
    total: hotels.length, page: 1, pageSize: 25,
  } }))
  await page.route('**/api/hotel-images/**', route => route.fulfill({ path: 'public\\images\\destinations\\kashmir-room-inspiration-01.jpg', contentType: 'image/jpeg' }))
  await page.route('**/api/itineraries*', route => route.fulfill(authorized
    ? { json: { authorized: true, storage: false } }
    : { status: 401, json: { error: 'Sign in required.' } }))
}

test('itinerary saves private follow-up details without putting the phone in the PDF or template', async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 900 } })
    await setup(page)
    const saved = []
    await page.route('**/api/guests', route => {
      const body = route.request().postDataJSON()
      saved.push(body)
      const { action, ...fields } = body
      assert.equal(action, 'create')
      return route.fulfill({ status: 201, json: { guest: { ...fields, version: 0, createdAt: '2026-12-18T10:00:00Z', updatedAt: '2026-12-18T10:00:00Z' } } })
    })
    await page.goto(`${origin}/admin/panel/itineraries`)
    await page.getByLabel('Guest name', { exact: true }).fill('Private Test Guest')
    await page.getByLabel('Phone number (private)').fill('+91 9876543210')
    await page.getByLabel('Number of days', { exact: true }).fill('4')
    await page.getByLabel('Number of guests', { exact: true }).fill('3')
    await page.getByLabel('Price per adult (INR)').fill('8000')
    await page.getByLabel('Arrival date (optional)').fill('2027-01-15')
    await page.getByLabel('Rooms per night', { exact: true }).fill('1')
    await page.getByRole('link', { name: 'Download itinerary PDF', exact: true }).waitFor({ timeout: 30000 })
    const pdfText = await page.evaluate(async () => {
      const frame = document.querySelector('iframe[title="Itinerary PDF preview"]')
      const bytes = await (await fetch(frame.src)).arrayBuffer()
      return new TextDecoder('latin1').decode(bytes)
    })
    assert.ok(pdfText.startsWith('%PDF-'))
    assert.equal(pdfText.includes('9876543210'), false)
    await page.getByLabel('Template name', { exact: true }).fill('Private test template')
    await page.getByRole('button', { name: 'Save as template', exact: true }).click()
    assert.equal(await page.evaluate(() => JSON.stringify(localStorage).includes('9876543210')), false)
    assert.equal(saved.length, 0)
    await page.getByRole('button', { name: 'Save shared package' }).click()
    await page.getByText('Guest saved.', { exact: false }).waitFor()
    assert.equal(saved.length, 1)
    assert.equal(saved[0].name, 'Private Test Guest')
    assert.equal(saved[0].phone, '9876543210')
    assert.equal(saved[0].startDate, '2027-01-15')
    assert.equal(saved[0].days, 4)
    assert.equal(saved[0].people, 3)
    assert.equal(saved[0].pricePerPerson, 8000)
    assert.equal(saved[0].comment, 'Shared the package')
    assert.equal(await page.getByRole('button', { name: 'Save shared package' }).count(), 0)
  } finally { await browser.close() }
})

test('guest save accepts national, +91 and WhatsApp-pasted numbers', async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 900 } })
    await setup(page)
    const saved = []
    await page.route('**/api/guests', route => {
      const body = route.request().postDataJSON()
      saved.push(body)
      const { action, ...fields } = body
      assert.equal(action, 'create')
      return route.fulfill({ status: 201, json: { guest: { ...fields, version: 0, createdAt: '2026-12-19T10:00:00Z', updatedAt: '2026-12-19T10:00:00Z' } } })
    })
    for (const phone of ['9876543210', '98765 43210', '+91 98765 43210', '\u200e+91\u00a098765\u202f43210\u200e', '\u2066+91 98765\u201143210\u2069']) {
      await page.goto(`${origin}/admin/panel/itineraries`)
      await page.getByLabel('Guest name', { exact: true }).fill('Phone Test Guest')
      await page.getByLabel('Phone number (private)').fill(phone)
      await page.getByLabel('Price per adult (INR)').fill('8000')
      await page.getByRole('button', { name: 'Save shared package' }).click()
      await page.getByText('Guest saved.', { exact: false }).waitFor()
      assert.equal(saved.at(-1).phone, '9876543210')
    }
    assert.equal(saved.length, 5)
  } finally { await browser.close() }
})

test('guest management supports search, edits, tap-to-call and confirmed deletion and reset', async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 900 } })
    let guests = [{ id: '00000000-0000-4000-8000-000000000001', name: 'Test Guest', phone: '9876543210', startDate: '2027-01-15', days: 5, people: 2, pricePerPerson: 8000, comment: 'Shared the package', version: 0, createdAt: '2026-12-18T10:00:00Z', updatedAt: '2026-12-18T10:00:00Z' }]
    await page.route('**/api/guests', route => {
      const body = route.request().postDataJSON()
      if (body.action === 'list') {
        const matching = guests.filter(guest => `${guest.name} ${guest.phone}`.toLowerCase().includes(body.search.toLowerCase()))
        return route.fulfill({ json: { guests: matching, total: matching.length, page: body.page, pageSize: 25 } })
      }
      if (route.request().method() === 'PATCH') {
        guests = guests.map(guest => guest.id === body.id ? { ...guest, ...body, version: guest.version + 1 } : guest)
        return route.fulfill({ json: { guest: guests.find(guest => guest.id === body.id) } })
      }
      if (route.request().method() === 'DELETE') {
        guests = body.reset ? [] : guests.filter(guest => guest.id !== body.id)
        return route.fulfill({ json: body.reset ? { reset: true } : { deleted: true } })
      }
      const { action, ...fields } = body
      assert.equal(action, 'create')
      const guest = { ...fields, version: 0, createdAt: '2026-12-18T10:00:00Z', updatedAt: '2026-12-18T10:00:00Z' }
      guests.push(guest)
      return route.fulfill({ status: 201, json: { guest } })
    })
    await page.goto(`${origin}/admin/panel/guests`)
    await page.getByText('Test Guest', { exact: true }).waitFor()
    assert.equal(await page.getByRole('link', { name: 'Call 9876543210' }).getAttribute('href'), 'tel:+919876543210')
    assert.equal(await page.getByRole('button', { name: 'View more details for Test Guest' }).getAttribute('aria-expanded'), 'false')
    assert.equal(await page.getByRole('button', { name: 'Edit Test Guest' }).count(), 0)
    await page.getByRole('button', { name: 'View more details for Test Guest' }).click()
    for (const width of [320, 390, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      assert.equal(await page.locator('.guest-management').evaluate(element => element.scrollWidth > element.clientWidth), false)
    }
    await page.setViewportSize({ width: 390, height: 900 })
    await page.getByRole('button', { name: 'Edit comment for Test Guest' }).click()
    assert.equal(await page.getByLabel('Latest comment').evaluate(element => document.activeElement === element), true)
    await page.getByLabel('Latest comment').fill('Call back tomorrow')
    await page.getByRole('button', { name: 'Save guest' }).click()
    await page.locator('.guest-editor').waitFor({ state: 'detached' })
    await page.locator('.guest-list').getByText('Call back tomorrow').waitFor()
    assert.equal(guests[0].comment, 'Call back tomorrow')
    await page.getByRole('button', { name: 'Edit Test Guest' }).click()
    assert.equal(await page.getByLabel('Name', { exact: true }).evaluate(element => document.activeElement === element), true)
    await page.getByLabel('Name', { exact: true }).fill('Updated Guest')
    await page.getByLabel('Phone', { exact: true }).fill('+91 98765 43211')
    await page.getByLabel('Start date', { exact: true }).fill('2027-02-01')
    await page.getByLabel('Price per person (INR)').fill('9000')
    await page.getByLabel('Days', { exact: true }).fill('6')
    await page.getByLabel('People', { exact: true }).fill('3')
    await page.getByRole('button', { name: 'Save guest' }).click()
    await page.locator('.guest-editor').waitFor({ state: 'detached' })
    await page.getByText('Updated Guest', { exact: true }).waitFor()
    assert.equal(guests[0].name, 'Updated Guest')
    assert.equal(guests[0].phone, '9876543211')
    assert.equal(guests[0].startDate, '2027-02-01')
    assert.equal(guests[0].pricePerPerson, 9000)
    assert.equal(guests[0].days, 6)
    assert.equal(guests[0].people, 3)
    await page.getByLabel('Search guest name or phone').fill('43211')
    await page.getByRole('button', { name: 'Search guests' }).click()
    await page.getByText('Updated Guest', { exact: true }).waitFor()
    page.once('dialog', dialog => dialog.dismiss())
    await page.getByRole('button', { name: 'Delete Updated Guest' }).click()
    assert.equal(guests.length, 1)
    page.once('dialog', dialog => dialog.accept())
    await page.getByRole('button', { name: 'Delete Updated Guest' }).click()
    await page.getByText('Guest deleted.').waitFor()
    assert.equal(guests.length, 0)
    await page.getByRole('button', { name: 'Add guest' }).click()
    await page.getByLabel('Name', { exact: true }).fill('Another Guest')
    await page.getByLabel('Phone', { exact: true }).fill('9876543210')
    await page.getByLabel('Days', { exact: true }).fill('3')
    await page.getByLabel('People', { exact: true }).fill('2')
    await page.getByLabel('Price per person (INR)').fill('5000')
    await page.getByRole('button', { name: 'Save guest' }).click()
    await page.getByText('Guest saved.').waitFor()
    assert.equal(guests.length, 1)
    page.once('dialog', dialog => dialog.dismiss())
    await page.getByRole('button', { name: 'Reset all' }).click()
    assert.equal(guests.length, 1)
    page.once('dialog', dialog => dialog.accept())
    await page.getByRole('button', { name: 'Reset all' }).click()
    await page.getByText('All guest records deleted.').waitFor()
    assert.equal(guests.length, 0)
  } finally { await browser.close() }
})

test('compact guest list keeps every phone callable while details expand independently', async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 900 } })
    const guests = Array.from({ length: 5 }, (_, index) => ({ id: `00000000-0000-4000-8000-00000000000${index + 1}`, name: `Guest ${index + 1}`, phone: `987654321${index}`, startDate: '2027-01-15', days: 5, people: 2, pricePerPerson: 8000, comment: `Follow-up ${index + 1}`, version: 0, createdAt: '2026-12-18T10:00:00Z', updatedAt: '2026-12-19T10:00:00Z' }))
    await page.route('**/api/guests', route => route.fulfill({ json: { guests, total: guests.length, page: 1, pageSize: 25 } }))
    await page.goto(`${origin}/admin/panel/guests`)
    await page.getByText('Guest 1', { exact: true }).waitFor()
    for (const guest of guests) {
      assert.equal(await page.getByRole('link', { name: `Call ${guest.phone}` }).getAttribute('href'), `tel:+91${guest.phone}`)
      assert.equal(await page.getByText(guest.comment, { exact: true }).isVisible(), false)
      assert.ok((await page.locator('.guest-record').filter({ hasText: guest.name }).boundingBox()).height <= 100)
    }
    await page.getByRole('button', { name: 'View more details for Guest 1' }).click()
    assert.equal(await page.getByText('Follow-up 1', { exact: true }).isVisible(), true)
    assert.equal(await page.getByText('Follow-up 2', { exact: true }).isVisible(), false)
    assert.equal(await page.getByRole('link', { name: 'Call 9876543211' }).isVisible(), true)
    await page.getByRole('button', { name: 'View less details for Guest 1' }).click()
    assert.equal(await page.getByText('Follow-up 1', { exact: true }).isVisible(), false)
  } finally { await browser.close() }
})

test('mobile guest records keep long names, comments and actions within the screen', async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  try {
    const page = await browser.newPage({ viewport: { width: 320, height: 800 } })
    const name = 'LongGuestName'.repeat(4)
    const comment = 'FollowUpDetails'.repeat(35)
    const guest = { id: '00000000-0000-4000-8000-000000000001', name, phone: '9876543210', startDate: '2027-01-15', days: 5, people: 4, pricePerPerson: 8000, comment, version: 0, createdAt: '2026-12-18T10:00:00Z', updatedAt: '2026-12-19T10:00:00Z' }
    await page.route('**/api/guests', route => route.fulfill({ json: { guests: [guest], total: 1, page: 1, pageSize: 25 } }))
    await page.goto(`${origin}/admin/panel/guests`)
    const row = page.locator('.guest-record')
    await row.waitFor()
    for (const width of [320, 390, 700, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
      if (width <= 700) {
        assert.equal(await row.evaluate(element => element.scrollWidth > element.clientWidth), false)
        const nameBox = await row.locator('.guest-name').boundingBox()
        const actionsBox = await row.locator('.guest-expand').boundingBox()
        assert.ok(nameBox.x + nameBox.width <= actionsBox.x)
        assert.ok((await row.getByRole('link', { name: 'Call 9876543210' }).boundingBox()).height >= 44)
      }
    }
    await page.setViewportSize({ width: 320, height: 800 })
    await row.getByRole('button', { name: `View more details for ${name}` }).click()
    await row.getByRole('button', { name: `Edit comment for ${name}` }).click()
    assert.equal(await page.getByLabel('Latest comment').evaluate(element => document.activeElement === element), true)
    assert.equal(await page.getByLabel('Latest comment').inputValue(), comment)
    assert.equal(await page.locator('.guest-editor').evaluate(element => element.scrollWidth > element.clientWidth), false)
    await page.getByRole('button', { name: 'Cancel' }).click()
    await row.getByRole('button', { name: `Edit ${name}`, exact: true }).click()
    assert.equal(await page.getByLabel('Name', { exact: true }).inputValue(), name)
  } finally { await browser.close() }
})

test('guest edit failure keeps the comment and shows the error beside the editor', async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  try {
    const page = await browser.newPage({ viewport: { width: 320, height: 800 } })
    const guest = { id: '00000000-0000-4000-8000-000000000001', name: 'Test Guest', phone: '9876543210', startDate: '', days: 5, people: 2, pricePerPerson: 8000, comment: 'Shared the package', version: 0, createdAt: '2026-12-18T10:00:00Z', updatedAt: '2026-12-19T10:00:00Z' }
    await page.route('**/api/guests', route => route.request().method() === 'PATCH'
      ? route.fulfill({ status: 503, json: { error: 'Could not save this guest.' } })
      : route.fulfill({ json: { guests: [guest], total: 1, page: 1, pageSize: 25 } }))
    await page.goto(`${origin}/admin/panel/guests`)
    await page.getByRole('button', { name: 'View more details for Test Guest' }).click()
    await page.getByRole('button', { name: 'Edit comment for Test Guest' }).click()
    await page.getByLabel('Latest comment').fill('Call back later')
    await page.getByRole('button', { name: 'Save guest' }).click()
    await page.locator('.guest-editor').getByRole('alert').getByText('Could not save this guest.').waitFor()
    assert.equal(await page.getByLabel('Latest comment').inputValue(), 'Call back later')
    assert.equal(await page.getByText('Guest saved.').count(), 0)
  } finally { await browser.close() }
})

test('guest save failure can be retried without a false success or duplicate request ID', async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  try {
    const page = await browser.newPage()
    await setup(page)
    const attempts = []
    await page.route('**/api/guests', route => {
      const body = route.request().postDataJSON()
      attempts.push(body)
      if (attempts.length === 1) return route.fulfill({ status: 503, json: { error: 'Temporary storage failure.' } })
      const { action, ...fields } = body
      assert.equal(action, 'create')
      return route.fulfill({ json: { guest: { ...fields, version: 0, createdAt: '2026-12-18T10:00:00Z', updatedAt: '2026-12-18T10:00:00Z' } } })
    })
    await page.goto(`${origin}/admin/panel/itineraries`)
    await page.getByLabel('Guest name', { exact: true }).fill('Retry Guest')
    await page.getByLabel('Phone number (private)').fill('\u2066+91 98765\u201143210\u2069')
    await page.getByRole('button', { name: 'Save shared package' }).click()
    await page.getByText('Enter the price per adult before saving the guest.').waitFor()
    assert.equal(attempts.length, 0)
    await page.getByLabel('Price per adult (INR)').fill('8000')
    await page.getByRole('button', { name: 'Save shared package' }).click()
    await page.getByText('Temporary storage failure.').waitFor()
    assert.equal(await page.getByText('Guest saved.', { exact: false }).count(), 0)
    await page.getByRole('button', { name: 'Save shared package' }).click()
    await page.getByText('Guest saved.', { exact: false }).waitFor()
    assert.equal(attempts.length, 2)
    assert.equal(attempts[0].id, attempts[1].id)
  } finally { await browser.close() }
})

test('guest management requires an owner session', async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  try {
    const page = await browser.newPage()
    await page.route('**/api/guests', route => route.fulfill({ status: 401, json: { error: 'Please sign in.' } }))
    await page.goto(`${origin}/admin/panel/guests`)
    await page.getByText('Sign in through', { exact: false }).waitFor()
    assert.equal(await page.getByRole('button', { name: 'Add guest' }).count(), 0)
  } finally { await browser.close() }
})

test('guest follow-up saves, updates and deletes in local D1', { skip: !process.env.AVELOF_GUEST_INTEGRATION_URL }, async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 900 } })
    const origin = process.env.AVELOF_GUEST_INTEGRATION_URL
    const name = `Guest Test ${crypto.randomUUID().slice(0, 8)}`
    await page.goto(`${origin}/admin/panel`)
    await page.getByLabel('Username').fill(business.phone)
    await page.getByLabel('Password').fill('123456789012345678901234567890123456789012345678')
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    await page.getByRole('navigation', { name: 'Owner sections' }).waitFor()
    await page.goto(`${origin}/admin/panel/itineraries`)
    await page.getByLabel('Guest name', { exact: true }).fill(name)
    await page.getByLabel('Phone number (private)').fill('\u2066+91 98765\u201143210\u2069')
    await page.getByLabel('Number of days', { exact: true }).fill('4')
    await page.getByLabel('Number of guests', { exact: true }).fill('3')
    await page.getByLabel('Price per adult (INR)').fill('8000')
    await page.getByLabel('Arrival date (optional)').fill('2027-01-15')
    await page.getByRole('button', { name: 'Save shared package' }).click()
    await page.getByText('Guest saved.', { exact: false }).waitFor()
    await page.goto(`${origin}/admin/panel/guests`)
    await page.getByText(name, { exact: true }).waitFor()
    assert.equal(await page.getByRole('link', { name: 'Call 9876543210' }).getAttribute('href'), 'tel:+919876543210')
    await page.getByRole('button', { name: `View more details for ${name}` }).click()
    await page.getByRole('button', { name: `Edit comment for ${name}` }).click()
    assert.equal(await page.getByLabel('Latest comment').evaluate(element => document.activeElement === element), true)
    await page.getByLabel('Latest comment').fill('Called and discussed the package')
    await page.getByRole('button', { name: 'Save guest' }).click()
    await page.getByText('Called and discussed the package').waitFor()
    await page.reload()
    await page.getByRole('button', { name: `View more details for ${name}` }).click()
    await page.getByText('Called and discussed the package').waitFor()
    page.once('dialog', dialog => dialog.accept())
    await page.getByRole('button', { name: `Delete ${name}` }).click()
    await page.getByText('Guest deleted.').waitFor()
    await page.reload()
    await page.getByText('No guests found.').waitFor()
  } finally { await browser.close() }
})

test('preview lists missing and invalid fields and generates when corrected', async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 900 } })
    const frameViolations = []
    page.on('console', message => {
      if (message.text().includes('frame-src') && message.text().includes('Content Security Policy')) frameViolations.push(message.text())
    })
    await setup(page)
    await page.goto(`${origin}/admin/panel/itineraries`)
    const preview = page.getByRole('complementary', { name: 'PDF preview' })
    await preview.getByText('PDF not ready. Complete these details:').waitFor()
    await preview.getByRole('link', { name: /Guest name: Enter the guest name first/ }).waitFor()
    await preview.getByRole('link', { name: /Rooms per night: Enter the number of rooms per night/ }).waitFor()
    assert.equal(await preview.getByRole('link', { name: /Guest name/ }).getAttribute('href'), '#itinerary-guest')
    assert.equal(await preview.getByRole('link', { name: /Rooms per night/ }).getAttribute('href'), '#itinerary-overview')
    await page.getByLabel('Guest name', { exact: true }).fill('Test Guest')
    await page.getByLabel('Rooms per night', { exact: true }).fill('1')
    await page.getByRole('link', { name: 'Download itinerary PDF', exact: true }).waitFor({ timeout: 30000 })
    await page.waitForFunction(() => {
      const frame = document.querySelector('iframe[title="Itinerary PDF preview"]')
      return frame?.contentWindow?.location.href.startsWith('blob:')
    })
    assert.deepEqual(frameViolations, [])
    await page.getByLabel('Day 2 description').fill('')
    await preview.getByRole('link', { name: /Day 2 description:/ }).waitFor()
    assert.equal(await preview.getByRole('link', { name: /Day 2 description:/ }).getAttribute('href'), '#itinerary-days')
    assert.equal(await page.getByRole('link', { name: 'Download itinerary PDF', exact: true }).count(), 0)
    await page.getByLabel('Day 2 description').fill('Return home after a wonderful trip.')
    await page.getByRole('link', { name: 'Download itinerary PDF', exact: true }).waitFor({ timeout: 30000 })
  } finally { await browser.close() }
})

test('Daksum can be selected as an overnight and assigned a custom hotel', async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  try {
    const page = await browser.newPage()
    await setup(page)
    await page.goto(`${origin}/admin/panel/itineraries`)
    await page.getByLabel('Number of days', { exact: true }).fill('3')
    await page.getByLabel('Day 2 destination').selectOption({ label: 'Daksum' })
    const stay = page.getByRole('group', { name: 'Daksum · 1 night', exact: true })
    await stay.waitFor()
    await stay.getByLabel('Daksum hotel name (optional)', { exact: true }).fill('My Daksum Hotel')
    await stay.getByText('My Daksum Hotel', { exact: true }).waitFor()
  } finally { await browser.close() }
})

test('Shikara duration can be changed to 90 minutes and is marked for confirmation', async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  try {
    const page = await browser.newPage()
    await setup(page)
    await page.goto(`${origin}/admin/panel/itineraries`)
    await page.locator('.itinerary-package-checklist summary').click()
    const duration = page.getByLabel('Shikara ride duration')
    assert.equal(await duration.inputValue(), '60')
    await duration.selectOption('90')
    assert.equal(await duration.inputValue(), '90')
    await page.getByRole('checkbox', { name: '90-minute Shikara ride request (availability and any extra charge to be confirmed)', exact: true }).waitFor()
    await page.getByText('90 minutes is a request; confirm availability and any additional charge before confirming the itinerary.', { exact: true }).waitFor()
  } finally { await browser.close() }
})

test('payment configuration errors block preview until retry succeeds', async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  try {
    const page = await browser.newPage()
    await setup(page)
    let configured = false
    await page.route('**/api/itinerary-payment', route => route.fulfill(configured
      ? { json: { accountName: 'Test Owner', bankName: 'HDFC', accountNumber: '123456789012', ifsc: 'TEST0123456', upiId: 'test@example' } }
      : { status: 503, json: { error: 'Payment details not configured.' } }))
    await page.goto(`${origin}/admin/panel/itineraries`)
    await page.getByLabel('Guest name', { exact: true }).fill('Test Guest')
    await page.getByLabel('Rooms per night', { exact: true }).fill('1')
    await page.getByText('Could not load itinerary payment details.', { exact: false }).waitFor()
    assert.equal(await page.getByRole('link', { name: 'Download itinerary PDF', exact: true }).count(), 0)
    configured = true
    await page.getByRole('button', { name: 'Retry preview' }).click()
    await page.getByRole('link', { name: 'Download itinerary PDF', exact: true }).waitFor({ timeout: 30000 })
    await page.getByLabel('Template name', { exact: true }).fill('Test template')
    await page.getByRole('button', { name: 'Save as template', exact: true }).click()
    const stored = await page.evaluate(() => JSON.stringify(localStorage))
    assert.equal(stored.includes('test@example'), false)
    assert.equal(stored.includes('123456789012'), false)
  } finally { await browser.close() }
})

test('leisure sightseeing follows the previous overnight and remains editable', async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  try {
    const page = await browser.newPage()
    await setup(page)
    await page.goto(`${origin}/admin/panel/itineraries`)
    await page.getByLabel('Number of days').fill('4')
    await page.getByLabel('Day 2 type').selectOption('Leisure')
    const sights = page.getByLabel('Day 2 sightseeing (one per line, up to 5)')
    assert.match(await sights.inputValue(), /Dal Lake/)
    assert.match(await sights.inputValue(), /Mughal gardens/)
    assert.match(await sights.inputValue(), /Hazratbal/)
    await page.getByLabel('Day 2 type').selectOption('Travel')
    await page.getByLabel('Day 2 destination').selectOption('Sonamarg')
    await page.getByLabel('Day 2 overnight').selectOption('Sonamarg')
    await page.getByLabel('Day 3 type').selectOption('Leisure')
    const nextSights = page.getByLabel('Day 3 sightseeing (one per line, up to 5)')
    assert.match(await nextSights.inputValue(), /Thajiwas area/)
    assert.match(await nextSights.inputValue(), /Sind River/)
    assert.match(await nextSights.inputValue(), /Sonamarg meadow/)
    await nextSights.fill('A custom sightseeing plan')
    assert.equal(await nextSights.inputValue(), 'A custom sightseeing plan')
  } finally { await browser.close() }
})

test('itinerary hotel filters retain selections across package, above and below categories', async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 900 } })
    await setup(page)
    const stays = [
      { ...property('00000000-0000-4000-8000-000000000011', 'Srinagar Classic Stay', 'Classic - 3-star'), location: 'Srinagar' },
      { ...property('00000000-0000-4000-8000-000000000012', 'Pahalgam Classic Stay', 'Classic - 3-star'), location: 'Pahalgam' },
      { ...property('00000000-0000-4000-8000-000000000013', 'Pahalgam Premium Stay', 'Premium - 3-star'), location: 'Pahalgam' },
      { ...property('00000000-0000-4000-8000-000000000014', 'Pahalgam Luxury Stay', 'Luxury - 5-star'), location: 'Pahalgam' },
      { ...property('00000000-0000-4000-8000-000000000015', 'Pahalgam Comfort Stay', 'Comfort - 2-star'), location: 'Pahalgam' },
    ]
    await page.route('**/api/hotels*', route => route.fulfill({ json: { hotels: stays, total: stays.length, page: 1, pageSize: 25 } }))
    await page.goto(`${origin}/admin/panel/itineraries`, { waitUntil: 'domcontentloaded' })
    await page.getByLabel('Guest name', { exact: true }).fill('Upgrade Test')
    await page.getByLabel('Rooms per night', { exact: true }).fill('1')
    await page.getByLabel('Package tier').selectOption('classic')
    await page.getByLabel('Number of days').fill('3')
    await page.getByLabel('Day 2 destination').selectOption('Pahalgam')
    const srinagar = page.getByRole('group', { name: 'Srinagar · 1 night', exact: true })
    const pahalgam = page.getByRole('group', { name: 'Pahalgam · 1 night', exact: true })
    await srinagar.locator('summary').click()
    await srinagar.getByRole('checkbox', { name: 'Srinagar Classic Stay · Classic - 3-star', exact: true }).check()
    await pahalgam.locator('summary').click()
    assert.equal(await pahalgam.getByRole('checkbox', { name: 'Pahalgam Classic Stay · Classic - 3-star', exact: true }).count(), 1)
    assert.equal(await pahalgam.getByRole('checkbox', { name: 'Pahalgam Premium Stay · Premium - 3-star', exact: true }).count(), 0)
    assert.equal(await pahalgam.getByRole('checkbox', { name: 'Pahalgam Comfort Stay · Comfort - 2-star', exact: true }).count(), 0)
    await pahalgam.getByRole('checkbox', { name: 'Show above category hotels', exact: true }).check()
    await pahalgam.getByRole('checkbox', { name: 'Pahalgam Luxury Stay · Luxury - 5-star', exact: true }).check()
    await pahalgam.getByRole('checkbox', { name: 'Pahalgam Classic Stay · Classic - 3-star', exact: true }).check()
    await pahalgam.getByRole('checkbox', { name: 'Show below category hotels', exact: true }).check()
    await pahalgam.getByRole('checkbox', { name: 'Pahalgam Comfort Stay · Comfort - 2-star', exact: true }).check()
    assert.equal(await pahalgam.getByRole('checkbox', { name: 'Pahalgam Premium Stay · Premium - 3-star', exact: true }).isDisabled(), true)
    await pahalgam.getByRole('button', { name: 'Use Premium category', exact: true }).click()
    assert.equal(await pahalgam.getByText('Premium hotel', { exact: true }).count(), 1)
    for (const name of ['Pahalgam Classic Stay · Classic - 3-star', 'Pahalgam Luxury Stay · Luxury - 5-star', 'Pahalgam Comfort Stay · Comfort - 2-star']) assert.equal(await pahalgam.getByRole('checkbox', { name, exact: true }).isChecked(), true)
    assert.equal(await srinagar.getByRole('checkbox', { name: 'Srinagar Classic Stay · Classic - 3-star', exact: true }).isChecked(), true)
    assert.equal(await page.getByLabel('Package tier').inputValue(), 'classic')
    await page.getByLabel('Template name', { exact: true }).fill('Mixed categories')
    await page.getByRole('button', { name: 'Save as template', exact: true }).click()
    await page.getByRole('button', { name: 'Open Mixed categories', exact: true }).waitFor()
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('avelof:itinerary-templates:v1')))
    assert.equal(saved[0].draft.hotelTiers.Pahalgam, 'premium')
    assert.equal(saved[0].draft.hotelChoices.Pahalgam.length, 3)
    await page.getByLabel('Package tier').selectOption('luxury')
    assert.equal(await pahalgam.getByRole('checkbox', { name: 'Pahalgam Luxury Stay · Luxury - 5-star', exact: true }).isChecked(), true)
    assert.equal(await srinagar.getByText('Luxury hotel', { exact: true }).count(), 1)
    page.once('dialog', dialog => dialog.accept())
    await page.getByRole('button', { name: 'Open Mixed categories', exact: true }).click()
    assert.equal(await page.getByLabel('Package tier').inputValue(), 'classic')
    assert.equal(await pahalgam.getByRole('checkbox', { name: 'Pahalgam Classic Stay · Classic - 3-star', exact: true }).isChecked(), true)
    await pahalgam.getByRole('checkbox', { name: 'Show above category hotels', exact: true }).check()
    await pahalgam.getByRole('checkbox', { name: 'Show below category hotels', exact: true }).check()
    assert.equal(await pahalgam.getByRole('checkbox', { name: 'Pahalgam Luxury Stay · Luxury - 5-star', exact: true }).isChecked(), true)
    assert.equal(await pahalgam.getByRole('checkbox', { name: 'Pahalgam Comfort Stay · Comfort - 2-star', exact: true }).isChecked(), true)
    await pahalgam.getByRole('checkbox', { name: 'Show above category hotels', exact: true }).uncheck()
    assert.match(await pahalgam.innerText(), /Pahalgam Luxury Stay/)
    await pahalgam.getByRole('checkbox', { name: 'Show above category hotels', exact: true }).check()
    assert.equal(await pahalgam.getByRole('checkbox', { name: 'Pahalgam Luxury Stay · Luxury - 5-star', exact: true }).isChecked(), true)
    await pahalgam.getByRole('button', { name: 'Package default (Classic)', exact: true }).click()
    assert.equal(await pahalgam.getByText('Classic hotel', { exact: true }).count(), 1)
    assert.equal(await pahalgam.getByRole('checkbox', { name: 'Pahalgam Classic Stay · Classic - 3-star', exact: true }).isChecked(), true)
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
    }
  } finally { await browser.close() }
})

test('cab quantities can be cleared and Gondola tickets follow adults and children', async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 900 } })
    await setup(page)
    await page.goto(`${origin}/admin/panel/itineraries`)
    await page.getByLabel('Guest name', { exact: true }).fill('Quantity Test')
    await page.getByLabel('Number of guests', { exact: true }).fill('5')
    await page.getByLabel('Number of adults', { exact: true }).fill('3')
    await page.getByLabel('Number of children (7-15 years)', { exact: true }).fill('2')
    await page.locator('.itinerary-package-checklist summary').click()
    await page.getByRole('checkbox', { name: 'Chain vehicles from Tangmarg to Gulmarg during snowfall', exact: true }).check()
    const quantity = page.locator('#qty-chain-vehicle')
    assert.equal(await quantity.inputValue(), '1')
    await quantity.fill('')
    assert.equal(await quantity.inputValue(), '')
    await quantity.fill('3')
    assert.equal(await quantity.inputValue(), '3')
    await quantity.fill('')
    await quantity.blur()
    assert.equal(await quantity.inputValue(), '1')
    await page.getByRole('checkbox', { name: 'Chain vehicles in Sonamarg during snowfall', exact: true }).check()
    const sonamargQuantity = page.locator('#qty-sonamarg-chain')
    assert.equal(await sonamargQuantity.inputValue(), '1')
    assert.equal(await page.getByText('INR 3,000 per vehicle', { exact: true }).count(), 2)
    await page.getByRole('checkbox', { name: 'Gulmarg Gondola tickets (subject to availability)', exact: true }).check()
    const tickets = page.getByLabel('Number of Gondola guests', { exact: true })
    assert.equal(await tickets.inputValue(), '5')
    assert.equal(await tickets.getAttribute('readonly'), '')
    await page.getByLabel('Number of children (7-15 years)', { exact: true }).fill('4')
    assert.equal(await tickets.inputValue(), '7')
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
    }
  } finally { await browser.close() }
})

test('older itinerary templates gain Sonamarg chain vehicles and updated snowfall labels', async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  try {
    const page = await browser.newPage()
    await setup(page)
    await page.goto(`${origin}/admin/panel/itineraries`)
    const assertVehicleOrder = async () => {
      const labels = await page.locator('.itinerary-package-item > label:first-child').allTextContents()
      const first = labels.indexOf('Chain vehicles from Tangmarg to Gulmarg during snowfall')
      assert.ok(first >= 0)
      assert.deepEqual(labels.slice(first, first + 3), [
        'Chain vehicles from Tangmarg to Gulmarg during snowfall',
        'Chain vehicles in Sonamarg during snowfall',
        'Pahalgam union cabs for Aru Valley, Betaab Valley and Chandanwari',
      ])
    }
    await assertVehicleOrder()
    await page.getByLabel('Guest name', { exact: true }).fill('Template Guest')
    await page.getByLabel('Rooms per night', { exact: true }).fill('1')
    await page.getByLabel('Template name', { exact: true }).fill('Old plan')
    await page.getByRole('button', { name: 'Save as template', exact: true }).click()
    await page.getByRole('status').filter({ hasText: 'Template saved in this browser only' }).waitFor()
    await page.evaluate(() => {
      const key = 'avelof:itinerary-templates:v1'
      const templates = JSON.parse(localStorage.getItem(key))
      const draft = templates[0].draft
      draft.packageItems = draft.packageItems.filter(item => item.id !== 'sonamarg-chain')
      const chain = draft.packageItems.find(item => item.id === 'chain-vehicle')
      Object.assign(chain, { label: 'Chain vehicle in Gulmarg during bad weather', included: true, quantity: 2 })
      localStorage.setItem(key, JSON.stringify(templates))
    })
    page.on('dialog', dialog => dialog.accept())
    await page.reload()
    await page.getByRole('button', { name: 'Open Old plan', exact: true }).click()
    await page.locator('.itinerary-package-checklist summary').click()
    await assertVehicleOrder()
    assert.equal(await page.getByRole('checkbox', { name: 'Chain vehicles from Tangmarg to Gulmarg during snowfall', exact: true }).count(), 1)
    assert.equal(await page.getByRole('checkbox', { name: 'Chain vehicles in Sonamarg during snowfall', exact: true }).count(), 1)
    assert.equal(await page.locator('#qty-chain-vehicle').inputValue(), '2')
  } finally { await browser.close() }
})

test('builder hides editor when admin session is missing', async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  try {
    const page = await browser.newPage()
    await setup(page, false)
    await page.goto(`${origin}/admin/panel/itineraries`)
    await page.getByRole('link', { name: 'Owner sign-in', exact: true }).waitFor()
    assert.equal(await page.getByLabel('Guest name', { exact: true }).count(), 0)
    assert.equal(await page.locator('iframe').count(), 0)
    await page.goto(`${origin}/admin/panel/payments`)
    await page.getByRole('link', { name: 'Owner sign-in', exact: true }).waitFor()
    assert.equal(await page.getByLabel('Guest phone number', { exact: true }).count(), 0)
  } finally { await browser.close() }
})

test('separate Payments section downloads private branded receipts and rejects overpayments', async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 900 } })
    await setup(page)
    const writes = []
    page.on('request', request => { if (['POST', 'PATCH', 'PUT'].includes(request.method())) writes.push(request.url()) })
    await page.goto(`${origin}/admin/panel/payments`)
    await page.getByLabel('Receipt date', { exact: true }).fill('2026-12-07')
    await page.getByLabel('Guest name', { exact: true }).fill('Receipt Guest')
    await page.getByLabel('Guest phone number', { exact: true }).fill('+91 9876543210')
    await page.getByLabel('Trip / package', { exact: true }).fill('Kashmir holiday')
    await page.getByLabel('Total payment (INR)', { exact: true }).fill('30000.30')
    await page.getByLabel('Receipt number', { exact: true }).waitFor()
    await page.waitForFunction(() => document.querySelector('input[aria-label="Receipt number"]')?.value === '1052')
    assert.equal(await page.getByLabel('Receipt number', { exact: true }).inputValue(), '1052')
    assert.match(await page.locator('.receipt-number-input').innerText(), /AVELOF-2026-/)
    await page.getByLabel('Payment received (INR)', { exact: true }).fill('10000.10')
    const section = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Payment receipt', exact: true }) }).last()
    assert.match(await section.innerText(), /Total payment\s+INR 30,000.30/)
    assert.match(await section.innerText(), /Payment received\s+INR 10,000.10/)
    assert.match(await section.innerText(), /Pending payment\s+INR 20,000.20/)
    await page.getByRole('button', { name: 'Generate payment receipt', exact: true }).click()
    await section.getByRole('status').filter({ hasText: 'Receipt ready' }).waitFor()
    const downloadPromise = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Download payment receipt PDF', exact: true }).click()
    assert.equal((await downloadPromise).suggestedFilename(), 'AVELOF-2026-1052.pdf')
    assert.equal(await page.evaluate(() => localStorage.getItem('avelof:receipt-next-number:v1')), null)
    await page.getByLabel('Payment received (INR)', { exact: true }).fill('30001')
    await page.getByRole('button', { name: 'Generate payment receipt', exact: true }).click()
    await section.getByRole('alert').filter({ hasText: 'Received payment cannot exceed the total payment.' }).waitFor()
    assert.deepEqual(writes, [`${origin}/api/receipt-sequence`])
    page.once('dialog', dialog => dialog.accept())
    await page.goto(`${origin}/admin/panel/itineraries`)
    assert.equal(await page.getByRole('heading', { name: 'Payment receipt', exact: true }).count(), 0)
    assert.equal(await page.getByRole('link', { name: 'Payments', exact: true }).first().getAttribute('href'), '/admin/panel/payments')
  } finally { await browser.close() }
})

test('receipt number shows the year and reserves an owner-entered number safely', async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 900 } })
    await setup(page)
    let last = 1051
    const reserved = []
    await page.route('**/api/receipt-sequence', route => {
      if (route.request().method() === 'GET') return route.fulfill({ json: { sequence: last + 1 } })
      const requested = route.request().postDataJSON()?.sequence ?? last + 1
      if (requested <= last) return route.fulfill({ status: 409, json: { error: 'This receipt number is already used or below the next available number. Choose a higher number.' } })
      last = requested
      reserved.push(requested)
      return route.fulfill({ json: { sequence: requested } })
    })
    await page.goto(`${origin}/admin/panel/payments`)
    await page.getByLabel('Receipt date').fill('2026-12-07')
    await page.getByLabel('Guest name', { exact: true }).fill('Manual Receipt Guest')
    await page.getByLabel('Guest phone number').fill('9876543210')
    await page.getByLabel('Trip / package').fill('Kashmir trip')
    await page.getByLabel('Total payment (INR)').fill('30000')
    await page.waitForFunction(() => document.querySelector('input[aria-label="Receipt number"]')?.value === '1052')
    assert.match(await page.locator('.receipt-number-input').innerText(), /AVELOF-2026-/)
    await page.getByLabel('Receipt date').fill('2027-01-01')
    assert.match(await page.locator('.receipt-number-input').innerText(), /AVELOF-2027-/)
    await page.getByLabel('Receipt number', { exact: true }).fill('1100')
    page.once('dialog', dialog => dialog.dismiss())
    await page.getByRole('button', { name: 'Generate payment receipt' }).click()
    assert.deepEqual(reserved, [])
    page.once('dialog', dialog => dialog.accept())
    await page.getByRole('button', { name: 'Generate payment receipt' }).click()
    await page.getByRole('status').filter({ hasText: 'Receipt ready: AVELOF-2027-1100.pdf' }).waitFor()
    assert.deepEqual(reserved, [1100])
    const download = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Download payment receipt PDF' }).click()
    assert.equal((await download).suggestedFilename(), 'AVELOF-2027-1100.pdf')
    await page.getByLabel('Receipt number', { exact: true }).fill('1099')
    await page.getByRole('button', { name: 'Generate payment receipt' }).click()
    await page.getByRole('alert').filter({ hasText: 'Enter 1101 or a higher receipt number.' }).waitFor()
    assert.deepEqual(reserved, [1100])
  } finally { await browser.close() }
})

test('a receipt number taken on another device cannot be issued again', async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  try {
    const page = await browser.newPage()
    await setup(page)
    let next = 1052
    await page.route('**/api/receipt-sequence', route => {
      if (route.request().method() === 'GET') return route.fulfill({ json: { sequence: next } })
      return route.fulfill({ status: 409, json: { error: 'This receipt number is already used or below the next available number. Choose a higher number.' } })
    })
    await page.goto(`${origin}/admin/panel/payments`)
    await page.getByLabel('Guest name', { exact: true }).fill('Concurrent Receipt Guest')
    await page.getByLabel('Guest phone number').fill('9876543210')
    await page.getByLabel('Trip / package').fill('Kashmir trip')
    await page.getByLabel('Total payment (INR)').fill('30000')
    await page.waitForFunction(() => document.querySelector('input[aria-label="Receipt number"]')?.value === '1052')
    await page.getByLabel('Receipt number', { exact: true }).fill('1100')
    next = 1101
    page.once('dialog', dialog => dialog.accept())
    await page.getByRole('button', { name: 'Generate payment receipt' }).click()
    await page.getByRole('alert').filter({ hasText: 'This receipt number is already used' }).waitFor()
    assert.equal(await page.getByRole('button', { name: 'Download payment receipt PDF' }).count(), 0)
    await page.getByText('Next available: 1101.', { exact: false }).waitFor()
  } finally { await browser.close() }
})

test('local templates survive reload and preserve journey/checklist when guest details change', async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  try {
    const page = await browser.newPage()
    await setup(page)
    const writes = []
    page.on('request', request => { if (['POST', 'PATCH', 'PUT', 'DELETE'].includes(request.method())) writes.push(request.url()) })
    await page.goto(`${origin}/admin/panel/itineraries`)
    await page.getByLabel('Guest name', { exact: true }).fill('Previous Guest')
    await page.getByLabel('Rooms per night', { exact: true }).fill('2')
    await page.getByLabel('Number of days', { exact: true }).fill('4')
    await page.getByLabel('Price per person (INR)', { exact: true }).fill('12000')
    await page.getByLabel('Day 2 title', { exact: true }).fill('Custom sightseeing')
    await page.getByLabel('Template name', { exact: true }).fill('Family plan')
    await page.getByRole('button', { name: 'Save as template', exact: true }).click()
    await page.getByRole('status').filter({ hasText: 'Template saved in this browser only' }).waitFor()
    await page.getByLabel('Template name', { exact: true }).fill('Second plan')
    await page.getByRole('button', { name: 'Save as template', exact: true }).click()
    const stored = await page.evaluate(() => localStorage.getItem('avelof:itinerary-templates:v1'))
    assert.equal(JSON.parse(stored).length, 2)
    assert.ok(!stored.includes('Previous Guest'))
    page.once('dialog', dialog => dialog.accept())
    await page.reload()
    await page.getByRole('button', { name: 'Open Family plan', exact: true }).click()
    assert.equal(await page.getByLabel('Guest name', { exact: true }).inputValue(), '')
    assert.equal(await page.getByLabel('Rooms per night', { exact: true }).inputValue(), '2')
    assert.equal(await page.getByLabel('Number of days', { exact: true }).inputValue(), '4')
    assert.equal(await page.getByLabel('Day 2 title', { exact: true }).inputValue(), 'Custom sightseeing')
    assert.equal(await page.getByLabel('Price per person (INR)', { exact: true }).inputValue(), '12000')
    const checklist = await page.locator('.itinerary-package-checklist input[type=checkbox]').evaluateAll(inputs => inputs.map(input => input.checked))
    assert.ok(checklist.length > 0)
    await page.getByLabel('Guest name', { exact: true }).fill('New Guest')
    await page.getByLabel('Number of guests', { exact: true }).fill('6')
    await page.getByLabel('Price per person (INR)', { exact: true }).fill('17000')
    assert.equal(await page.getByLabel('Day 2 title', { exact: true }).inputValue(), 'Custom sightseeing')
    assert.deepEqual(await page.locator('.itinerary-package-checklist input[type=checkbox]').evaluateAll(inputs => inputs.map(input => input.checked)), checklist)
    assert.equal(await page.evaluate(() => localStorage.getItem('avelof:itinerary-templates:v1')), stored)
    page.once('dialog', dialog => dialog.accept())
    await page.getByRole('button', { name: 'Delete Second plan', exact: true }).click()
    assert.equal(await page.getByRole('button', { name: 'Open Second plan', exact: true }).count(), 0)
    assert.deepEqual(writes, [])
  } finally { await browser.close() }
})

test('receipt screenshot stays private and direct sharing uses exact receipt and itinerary filenames', async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  try {
    const page = await browser.newPage()
    await setup(page)
    await page.addInitScript(() => {
      globalThis.sharedPdfNames = []
      Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true })
      Object.defineProperty(navigator, 'share', { configurable: true, value: async data => {
        globalThis.sharedPdfNames.push(data.files[0].name)
      } })
    })

    let downloads = 0
    const writes = []
    page.on('download', () => downloads++)
    page.on('request', request => { if (['POST', 'PUT', 'PATCH'].includes(request.method())) writes.push(request.url()) })
    await page.goto(`${origin}/admin/panel/payments`)
    await page.getByLabel('Receipt date', { exact: true }).fill('2026-12-07')
    await page.getByLabel('Guest name', { exact: true }).fill('Share Guest')
    await page.getByLabel('Guest phone number', { exact: true }).fill('9876543210')
    await page.getByLabel('Trip / package', { exact: true }).fill('Kashmir trip')
    await page.getByLabel('Total payment (INR)', { exact: true }).fill('30000')
    await page.getByLabel('Payment received (INR)', { exact: true }).fill('10000')
    await page.getByLabel('Payment screenshot (optional)', { exact: true }).setInputFiles('public\\images\\destinations\\kashmir-room-inspiration-01.jpg')
    await page.getByRole('img', { name: 'Payment screenshot to include in receipt', exact: true }).waitFor()
    const colors = await page.locator('.receipt-summary > div').evaluateAll(elements => elements.map(element => getComputedStyle(element).color))
    assert.equal(new Set(colors).size, 3)
    await page.getByRole('button', { name: 'Generate payment receipt', exact: true }).click()
    await page.getByRole('button', { name: 'Share payment receipt PDF', exact: true }).click()
    await page.getByRole('status').filter({ hasText: 'Receipt exported' }).waitFor()
    assert.deepEqual(await page.evaluate(() => globalThis.sharedPdfNames), ['AVELOF-2026-1052.pdf'])
    assert.equal(downloads, 0)
    assert.ok(!await page.evaluate(() => JSON.stringify(localStorage).includes('data:image')))
    await page.getByRole('button', { name: 'New payment receipt', exact: true }).click()
    await page.waitForFunction(() => document.querySelector('input[aria-label="Receipt number"]')?.value === '1053')
    assert.equal(await page.getByRole('img', { name: 'Payment screenshot to include in receipt', exact: true }).count(), 0)
    await page.goto(`${origin}/admin/panel/itineraries`)
    await page.getByLabel('Guest name', { exact: true }).fill('Share Guest')
    await page.getByLabel('Rooms per night', { exact: true }).fill('1')
    const download = page.getByRole('link', { name: 'Download itinerary PDF', exact: true })
    await download.waitFor()
    const filename = await download.getAttribute('download')
    await page.getByRole('button', { name: 'Share itinerary PDF', exact: true }).click()
    assert.deepEqual(await page.evaluate(() => globalThis.sharedPdfNames), [filename])
    assert.equal(downloads, 0)
    assert.deepEqual(writes, [`${origin}/api/receipt-sequence`])
  } finally { await browser.close() }
})

test('payment numbers survive cleared storage and new browser contexts, and reservation errors block PDF generation', async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  let sequence = 1051
  let failure = false
  const reservations = []
  try {
    for (const year of [2026, 2026, 2027]) {
      const page = await browser.newPage()
      await setup(page)
      await page.route('**/api/receipt-sequence', route => {
        if (route.request().method() === 'GET') return route.fulfill({ json: { sequence: sequence + 1 } })
        reservations.push({ method: route.request().method(), body: route.request().postData() })
        return route.fulfill(failure
          ? { status: 503, json: { error: 'Receipt numbering unavailable.' } }
          : { json: { sequence: ++sequence } })
      })
      await page.goto(`${origin}/admin/panel/payments`)
      await page.evaluate(() => {
        localStorage.clear()
        localStorage.setItem('avelof:receipt-next-number:v1', '1050')
      })
      await page.getByLabel('Receipt date', { exact: true }).fill(`${year}-12-07`)
      await page.getByLabel('Guest name', { exact: true }).fill('Unique Receipt Guest')
      await page.getByLabel('Guest phone number', { exact: true }).fill('9876543210')
      await page.getByLabel('Trip / package', { exact: true }).fill('Kashmir trip')
      await page.getByLabel('Total payment (INR)', { exact: true }).fill('30000')
      failure = true
      await page.getByRole('button', { name: 'Generate payment receipt', exact: true }).click()
      await page.getByRole('alert').filter({ hasText: 'Receipt numbering unavailable.' }).waitFor()
      assert.equal(await page.getByRole('button', { name: 'Download payment receipt PDF', exact: true }).count(), 0)
      assert.equal(await page.getByLabel('Receipt number', { exact: true }).inputValue(), String(sequence + 1))
      failure = false
      const number = `AVELOF-${year}-${sequence + 1}`
      await page.getByRole('button', { name: 'Generate payment receipt', exact: true }).click()
      await page.getByRole('status').filter({ hasText: `Receipt ready: ${number}.pdf` }).waitFor()
      assert.equal(await page.getByLabel('Receipt number', { exact: true }).inputValue(), String(sequence))
      page.once('dialog', dialog => dialog.accept())
      await page.reload()
      await page.getByLabel('Receipt number', { exact: true }).waitFor()
      await page.waitForFunction(expected => document.querySelector('input[aria-label="Receipt number"]')?.value === expected, String(sequence + 1))
      await page.close()
    }
    assert.equal(sequence, 1054)
    assert.deepEqual(reservations, Array.from({ length: 6 }, () => ({ method: 'POST', body: null })))
  } finally { await browser.close() }
})

test('payment workspace computes per-person totals, fits all viewports and explains unsupported sharing', async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  try {
    const page = await browser.newPage()
    await setup(page)
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'share', { configurable: true, value: undefined })
      Object.defineProperty(navigator, 'canShare', { configurable: true, value: undefined })
    })
    await page.goto(`${origin}/admin/panel/payments`)
    await page.getByLabel('Guest name', { exact: true }).fill('Per Person Guest')
    await page.getByLabel('Guest phone number', { exact: true }).fill('9876543210')
    await page.getByLabel('Trip / package', { exact: true }).fill('Kashmir trip')
    await page.getByRole('button', { name: 'Per person × guests', exact: true }).click()
    await page.getByLabel('Price per person (INR)', { exact: true }).fill('15000.15')
    await page.getByLabel('Number of persons', { exact: true }).fill('2')
    assert.equal(await page.getByLabel('Total payment (INR)', { exact: true }).inputValue(), '30000.3')
    assert.equal(await page.getByLabel('Total payment (INR)', { exact: true }).getAttribute('readonly'), '')
    await page.getByLabel('Payment received (INR)', { exact: true }).fill('10000.1')
    assert.equal(await page.locator('.receipt-pending strong').innerText(), 'INR 20,000.20')
    await page.getByLabel('Number of persons', { exact: true }).fill('')
    await page.getByRole('button', { name: 'Generate payment receipt', exact: true }).click()
    assert.equal(await page.getByRole('button', { name: 'Share payment receipt PDF', exact: true }).count(), 0)
    await page.getByLabel('Number of persons', { exact: true }).fill('2')
    for (const dark of [false, true]) {
      if (dark) await page.getByRole('switch', { name: 'Dark mode', exact: true }).click()
      for (const width of [320, 390, 768, 1024, 1440]) {
        await page.setViewportSize({ width, height: 900 })
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `${width}px overflow`)
        assert.equal(await page.locator('.payment-workspace-grid').evaluate(element => getComputedStyle(element).gridTemplateColumns.split(' ').length), width <= 800 ? 1 : 2)
      }
    }
    await page.getByRole('button', { name: 'Generate payment receipt', exact: true }).click()
    const shareReceipt = page.getByRole('button', { name: 'Share payment receipt PDF', exact: true })
    await shareReceipt.waitFor()
    assert.equal(await shareReceipt.isEnabled(), true)
    let downloads = 0
    page.on('download', () => downloads++)
    await shareReceipt.click()
    await page.getByRole('alert').filter({ hasText: 'VS Code integrated browser' }).waitFor()
    assert.equal(downloads, 0)
    page.once('dialog', dialog => dialog.accept())
    await page.goto(`${origin}/admin/panel/itineraries`)
    await page.getByLabel('Guest name', { exact: true }).fill('Share Guest')
    await page.getByLabel('Rooms per night', { exact: true }).fill('1')
    const shareItinerary = page.getByRole('button', { name: 'Share itinerary PDF', exact: true })
    await shareItinerary.waitFor()
    assert.equal(await shareItinerary.isEnabled(), true)
    await shareItinerary.click()
    await page.getByRole('alert').filter({ hasText: 'VS Code integrated browser' }).waitFor()
    assert.equal(downloads, 0)
  } finally { await browser.close() }
})

test('itinerary editor navigation and refreshed cards keep fields accessible at every screen size', async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  try {
    const page = await browser.newPage()
    await setup(page)
    await page.goto(`${origin}/admin/panel/itineraries`)
    await page.getByLabel('Guest name', { exact: true }).fill('Editor Guest')
    await page.getByLabel('Rooms per night', { exact: true }).fill('1')
    await page.getByLabel('Number of days', { exact: true }).fill('4')
    const labels = ['Guest name', 'Package tier', 'Package title', 'Number of days', 'Number of guests', 'Rooms per night', 'Price per person (INR)', 'Advance payment (%)', 'Transport', 'Price wording']
    const nav = page.getByRole('navigation', { name: 'Itinerary editor sections', exact: true })
    for (const link of await nav.getByRole('link').all()) {
      const target = await link.getAttribute('href')
      assert.equal(await page.locator(target).count(), 1)
    }
    for (const dark of [false, true]) {
      if (dark) await page.getByRole('switch', { name: 'Dark mode', exact: true }).click()
      for (const width of [320, 390, 768, 1024, 1440]) {
        await page.setViewportSize({ width, height: 900 })
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `${width}px editor overflow`)
        for (const label of labels) assert.equal(await page.getByLabel(label, { exact: !['Package tier', 'Transport', 'Price wording'].includes(label) }).count(), 1, label)
      }
    }
    assert.equal(await page.getByLabel('Guest name', { exact: true }).inputValue(), 'Editor Guest')
    assert.equal(await page.getByLabel('Number of days', { exact: true }).inputValue(), '4')
    await page.getByRole('link', { name: 'Download itinerary PDF', exact: true }).waitFor()
  } finally { await browser.close() }
})

test('Katra can be an arrival, leisure day, destination and overnight stay', async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  try {
    const page = await browser.newPage()
    await setup(page)
    await page.goto(`${origin}/admin/panel/itineraries`)
    await page.getByLabel('Guest name', { exact: true }).fill('Katra Journey')
    await page.getByLabel('Rooms per night', { exact: true }).fill('1')
    await page.getByLabel('Number of days', { exact: true }).fill('4')
    await page.getByLabel('Arrival location').selectOption('Katra')
    assert.equal(await page.getByLabel('Day 1 type').inputValue(), 'Leisure')
    assert.equal(await page.getByLabel('Day 1 overnight').inputValue(), 'Katra')
    assert.match(await page.getByLabel('Day 1 description').inputValue(), /Mata Vaishno Devi/)
    await page.getByLabel('Day 1 type').selectOption('Travel')
    await page.getByLabel('Day 1 destination').selectOption('Srinagar')
    assert.equal(await page.getByLabel('Day 1 title', { exact: true }).inputValue(), 'Katra to Srinagar')
    await page.getByLabel('Arrival location').selectOption('Jammu')
    await page.getByLabel('Day 1 destination').selectOption('Katra')
    assert.equal(await page.getByLabel('Day 1 title', { exact: true }).inputValue(), 'Jammu to Katra')
    assert.match(await page.getByLabel('Day 1 description').inputValue(), /Mata Vaishno Devi/)
    assert.equal(await page.getByLabel('Day 1 overnight').inputValue(), 'Katra')
    await page.getByLabel('Day 2 type').selectOption('Leisure')
    assert.equal(await page.getByLabel('Day 2 overnight').inputValue(), 'Katra')
    assert.match(await page.getByLabel('Day 2 description').inputValue(), /Mata Vaishno Devi/)
    assert.equal(await page.getByRole('group', { name: /Katra · 2 nights/ }).count(), 1)
    await page.getByLabel('Day 3 destination').selectOption('Srinagar')
    assert.equal(await page.getByLabel('Day 3 title', { exact: true }).inputValue(), 'Katra to Srinagar')
    await page.getByLabel('Day 3 destination').selectOption('Shiv Khori')
    assert.equal(await page.getByLabel('Day 3 overnight').inputValue(), 'Katra')
    assert.match(await page.getByRole('group', { name: 'Day 3', exact: true }).innerText(), /Katra to Shiv Khori: approx\..*km/)
    assert.match(await page.getByRole('group', { name: 'Day 3', exact: true }).innerText(), /Shiv Khori to Katra: approx\..*km/)
    assert.deepEqual(await page.getByLabel('Day 3 overnight').locator('option').allTextContents(), ['Katra'])
    assert.match(await page.getByLabel('Day 3 description').inputValue(), /Shiv Khori cave shrine/)
    await page.getByLabel('Day 3 destination').selectOption('Patnitop')
    assert.equal(await page.getByLabel('Day 3 overnight').inputValue(), 'Patnitop')
    assert.match(await page.getByLabel('Day 3 sightseeing (one per line, up to 5)').inputValue(), /Nathatop/)
    await page.getByRole('link', { name: 'Download itinerary PDF', exact: true }).waitFor({ timeout: 30000 })
  } finally { await browser.close() }
})

test('fresh guest-named itineraries support 15 days, Jammu endpoints, Srinagar houseboats and download without persistence', async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  const requests = [], errors = []
  try {
    const page = await browser.newPage()
    page.on('pageerror', error => errors.push(error.message))
    page.on('dialog', dialog => dialog.accept())
    page.on('request', request => requests.push({ method: request.method(), url: request.url(), body: request.postData() }))
    await setup(page)
    await page.goto(`${origin}/admin/panel/itineraries`)
    const guest = page.getByLabel('Guest name', { exact: true })
    await guest.waitFor()
    assert.equal(await guest.inputValue(), '')
    assert.equal(await page.getByLabel('Number of days', { exact: true }).inputValue(), '2')
    assert.equal(await page.getByRole('button', { name: 'Save as template', exact: true }).count(), 1)
    assert.equal(await page.getByLabel(/Saved drafts/).count(), 0)
    assert.equal(await page.locator('iframe').count(), 0, 'PDF requires guest name')
    await guest.fill('Aisha Khan')
    assert.equal(await page.getByLabel('Rooms per night', { exact: true }).inputValue(), '')
    assert.equal(await page.getByRole('link', { name: 'Download itinerary PDF', exact: true }).count(), 0, 'included accommodation requires an explicit room count')
    const rooms = page.getByLabel('Rooms per night', { exact: true })
    await rooms.fill('3')
    await page.getByLabel('Room 3: extra bed', { exact: true }).check()
    assert.equal(await page.getByLabel('Room 1: extra bed', { exact: true }).isChecked(), false)
    assert.equal(await page.getByLabel('Room 2: extra bed', { exact: true }).isChecked(), false)
    assert.equal(await page.getByLabel('Room 3: extra bed', { exact: true }).isChecked(), true)
    await page.getByLabel('Room 1: extra bed', { exact: true }).check()
    await page.getByLabel('Room 2: extra bed', { exact: true }).check()
    assert.equal(await page.locator('.itinerary-room-list input:checked').count(), 3)
    await rooms.fill('2')
    assert.equal(await page.getByLabel('Room 3: extra bed', { exact: true }).count(), 0)
    assert.equal(await page.locator('.itinerary-room-list input:checked').count(), 2)
    await rooms.fill('3')
    assert.equal(await page.getByLabel('Room 3: extra bed', { exact: true }).isChecked(), false)
    await page.getByLabel('Room 2 type', { exact: true }).selectOption('Family')
    await page.getByLabel('Room 3 type', { exact: true }).selectOption('Triple')
    assert.equal(await page.getByLabel('Room 2: extra bed', { exact: true }).count(), 0, 'extra bed only for Double rooms')
    assert.equal(await page.getByLabel('Room 3: extra bed', { exact: true }).count(), 0)
    assert.equal(await page.getByLabel('Room 1: extra bed', { exact: true }).isChecked(), true)
    await page.getByLabel('Room 3 type', { exact: true }).selectOption('Double')
    assert.equal(await page.getByLabel('Room 3: extra bed', { exact: true }).isChecked(), false)
    await page.getByLabel('Package title', { exact: true }).fill('Family Kashmir journey')
    await page.getByLabel('Number of days', { exact: true }).fill('8')
    await page.getByLabel('Number of guests', { exact: true }).fill('4')
    await page.getByLabel('Price per person (INR)', { exact: true }).fill('21000')
    assert.deepEqual(await page.getByLabel('Transport').locator('option').evaluateAll(options => options.map(option => option.value)), rentalCars.map(vehicle => vehicle.name))
    await page.getByLabel('Transport').selectOption('Force Urbania')
    for (const label of ['Arrival location', 'Departure location']) {
      assert.deepEqual(await page.getByLabel(label).locator('option').allTextContents(), label === 'Arrival location' ? ['Srinagar', 'Jammu', 'Katra'] : ['Srinagar', 'Jammu'])
      await page.getByLabel(label).selectOption('Jammu')
      assert.equal(await page.getByLabel(label).inputValue(), 'Jammu')
    }
    assert.equal(await page.getByLabel('Day 1 type').inputValue(), 'Leisure')
    assert.equal(await page.getByLabel('Day 1 destination').isDisabled(), true)
    await page.getByLabel('Day 1 type').selectOption('Travel')
    await page.getByLabel('Day 1 destination').selectOption('Sonamarg')
    assert.equal(await page.getByLabel('Arrival location').inputValue(), 'Jammu', 'arrival remains independent')
    assert.equal(await page.getByLabel('Day 1 title', { exact: true }).inputValue(), 'Jammu to Sonamarg')
    assert.match(await page.getByLabel('Day 1 sightseeing (one per line, up to 5)').inputValue(), /Sind River/)
    assert.doesNotMatch(await page.getByLabel('Day 1 sightseeing (one per line, up to 5)').inputValue(), /Dal Lake/)
    await page.getByLabel('Day 1 destination').selectOption('Srinagar')
    assert.match(await page.getByLabel('Day 1 sightseeing (one per line, up to 5)').inputValue(), /Dal Lake/)
    await page.getByLabel('Day 1 type').selectOption('Leisure')
    assert.match(await page.getByLabel('Day 1 sightseeing (one per line, up to 5)').inputValue(), /Bahu Fort/)
    assert.doesNotMatch(await page.getByLabel('Day 1 sightseeing (one per line, up to 5)').inputValue(), /Dal Lake|Sind River/)
    await page.getByLabel('Day 1 type').selectOption('Travel')
    await page.getByLabel('Day 1 destination').selectOption('Sonamarg')
    await page.getByLabel('Day 1 overnight').selectOption('Srinagar')
    await page.getByLabel('Day 1 stay type').selectOption('Houseboat')
    await page.getByLabel('Day 1 overnight').selectOption('Sonamarg')
    assert.equal(await page.getByLabel('Day 1 stay type').inputValue(), 'Hotel')
    assert.deepEqual(await page.getByLabel('Day 1 stay type').locator('option').allTextContents(), ['Hotel'])
    await page.getByLabel('Day 2 destination').selectOption('Sonamarg')
    assert.ok(await page.getByLabel('Day 2 photo').locator('option').count() >= 8)
    assert.equal(await page.getByLabel('Day 2 overnight').inputValue(), 'Sonamarg')
    assert.match(await page.getByLabel('Day 2 sightseeing (one per line, up to 5)').inputValue(), /Sind River/)
    const dayTwo = page.getByRole('group', { name: 'Day 2', exact: true })
    const previousImage = await dayTwo.getByRole('img', { name: 'Sonamarg itinerary illustration', exact: true }).getAttribute('src')
    await page.getByLabel('Day 2 photo').selectOption({ index: 1 })
    assert.notEqual(await dayTwo.getByRole('img', { name: 'Sonamarg itinerary illustration', exact: true }).getAttribute('src'), previousImage)
    const sonamargStays = page.getByRole('group', { name: /Sonamarg ·.*nights?/ })
    await sonamargStays.locator('summary').click()
    await page.getByLabel('Sonamarg Premium Stay · Premium', { exact: true }).check()
    await page.getByRole('checkbox', { name: 'Sonamarg: use package category by default', exact: true }).check()
    assert.equal(await page.getByLabel('Sonamarg Premium Stay · Premium', { exact: true }).isChecked(), true)
    assert.equal(await page.getByRole('img', { name: 'Sonamarg Premium Stay selected photograph', exact: true }).count(), 1)
    assert.equal(await page.getByLabel('Sonamarg Deluxe Stay · Deluxe', { exact: true }).count(), 0)
    assert.match(await page.locator('.itinerary-editor-section strong').first().innerText(), /8 days \/ 7 nights.*84,000/)
    await page.locator('.itinerary-package-checklist summary').click()
    const checklist = page.locator('.itinerary-package-items')
    assert.equal(await checklist.getByRole('checkbox').first().getAttribute('type'), 'checkbox')
    assert.equal(await checklist.locator('.itinerary-package-item').first().getByRole('checkbox').isChecked(), true)
    await checklist.getByRole('checkbox', { name: 'Dinner', exact: true }).uncheck()
    assert.equal(await page.getByLabel('Meal plan', { exact: true }).inputValue(), 'breakfast')
    for (const label of ['Complimentary one-hour Shikara ride', 'Pahalgam union cab for Aru, Betaab and Chandanwari (ABC Valley)', 'Chain vehicle in Gulmarg during bad weather', 'Sonamarg union cab for Zojila Pass']) {
      await checklist.getByRole('checkbox', { name: label, exact: true }).check()
    }
    await page.getByLabel('Edit item 8 wording', { exact: true }).fill('One-hour Shikara ride on Dal Lake')
    assert.equal(await checklist.getByRole('checkbox', { name: 'One-hour Shikara ride on Dal Lake', exact: true }).isChecked(), true)
    await page.getByRole('button', { name: 'Add package item', exact: true }).click()
    await checklist.getByRole('checkbox', { name: 'Custom package item', exact: true }).check()
    assert.equal(await checklist.getByRole('checkbox', { name: 'Custom package item', exact: true }).isChecked(), true)
    await page.getByRole('button', { name: 'Remove item 19', exact: true }).click()
    const downloadLink = page.getByRole('link', { name: 'Download itinerary PDF', exact: true })
    await downloadLink.waitFor({ timeout: 30000 })
    assert.equal(await downloadLink.getAttribute('download'), 'AVELOF-Aisha-Khan-Itinerary.pdf')
    for (const width of [320, 390, 820, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `no overflow at ${width}px`)
    }
    await page.getByLabel('Package tier').selectOption('deluxe')
    await page.getByLabel('Sonamarg Deluxe Stay · Deluxe', { exact: true }).waitFor()
    assert.equal(await page.getByLabel('Number of days', { exact: true }).inputValue(), '8', 'tier changes do not load a template')
    assert.equal(await page.getByLabel('Price per person (INR)', { exact: true }).inputValue(), '21000')
    await page.getByLabel('Number of days', { exact: true }).fill('15')
    assert.equal(await page.getByRole('group', { name: 'Day 15', exact: true }).count(), 1)
    await page.getByLabel('Number of days', { exact: true }).fill('16')
    await page.getByRole('alert').filter({ hasText: 'between 2 and 15' }).waitFor()
    assert.equal(await downloadLink.count(), 0, 'invalid 16-day request cannot download a stale PDF')
    assert.equal(await page.getByRole('group', { name: 'Day 16', exact: true }).count(), 0)
    await page.getByLabel('Number of days', { exact: true }).fill('6')
    await downloadLink.waitFor({ timeout: 30000 })
    const downloadPromise = page.waitForEvent('download')
    await downloadLink.click()
    const download = await downloadPromise
    assert.equal(download.suggestedFilename(), 'AVELOF-Aisha-Khan-Itinerary.pdf')
    const stream = await download.createReadStream()
    const chunks = []
    for await (const chunk of stream) chunks.push(chunk)
    const pdf = Buffer.concat(chunks).toString('latin1')
    assert.ok(pdf.startsWith('%PDF-'))
    assert.ok(pdf.includes('Aisha Khan'))
    await download.delete()
    assert.equal(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]).includes('Aisha')), false)
    assert.equal(requests.some(request => request.method !== 'GET'), false, 'no save/upload/write requests')
    assert.equal(requests.some(request => `${request.url}${request.body}`.includes('Aisha')), false, 'guest details never reach the server')
    await page.reload()
    await guest.waitFor()
    assert.equal(await guest.inputValue(), '', 'reload starts fresh')
    assert.equal(await page.getByLabel('Number of days', { exact: true }).inputValue(), '2')
    assert.deepEqual(errors, [])
  } finally { await browser.close() }
})

test('numeric inputs can be cleared and retyped without forced zeros; meal dropdown updates the checklist', async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  try {
    const page = await browser.newPage()
    page.on('dialog', dialog => dialog.accept())
    await setup(page)
    await page.goto(`${origin}/admin/panel/itineraries`)
    await page.getByLabel('Guest name', { exact: true }).fill('Numeric Check')
    for (const [label, value] of [['Number of days', '5'], ['Number of guests', '3'], ['Rooms per night', '2'], ['Price per person (INR)', '14500'], ['Advance payment (%)', '30']]) {
      const input = page.getByLabel(label, { exact: true })
      await input.fill('')
      assert.equal(await input.inputValue(), '', `${label} can be empty during editing`)
      assert.equal(await page.getByRole('link', { name: 'Download itinerary PDF', exact: true }).count(), 0)
      await input.pressSequentially(value)
      assert.equal(await input.inputValue(), value, `${label} has no forced leading zero`)
    }
    const price = page.getByLabel('Price per person (INR)', { exact: true })
    await price.fill('014500')
    await price.blur()
    assert.equal(await price.inputValue(), '14500')
    await page.locator('.itinerary-package-checklist summary').click()
    const checklist = page.locator('.itinerary-package-items')
    assert.equal(await checklist.getByRole('checkbox').count(), 18)
    assert.equal(await checklist.getByRole('checkbox', { name: 'Hotel stays', exact: true }).count(), 1)
    assert.equal(await checklist.getByRole('checkbox', { name: /Centralised|Tangmarg|Personal expenses/ }).count(), 0)
    assert.equal(await checklist.getByRole('checkbox', { name: 'Winter boots, jackets and sweaters', exact: true }).count(), 1)
    const meals = page.getByLabel('Meal plan', { exact: true })
    assert.deepEqual(await meals.locator('option').allTextContents(), ['Breakfast & dinner', 'Breakfast only', 'Dinner only', 'Meals not included'])
    for (const choice of ['both', 'breakfast', 'dinner', 'none']) {
      await meals.selectOption(choice)
      assert.equal(await checklist.getByRole('checkbox', { name: 'Breakfast', exact: true }).isChecked(), ['both', 'breakfast'].includes(choice))
      assert.equal(await checklist.getByRole('checkbox', { name: 'Dinner', exact: true }).isChecked(), ['both', 'dinner'].includes(choice))
    }
    await checklist.getByRole('checkbox', { name: 'Dinner', exact: true }).check()
    assert.equal(await meals.inputValue(), 'dinner')
    await page.getByLabel('Advance payment (%)', { exact: true }).fill('0')
    await page.getByRole('link', { name: 'Download itinerary PDF', exact: true }).waitFor({ timeout: 30000 })
    await page.getByLabel('Price per person (INR)', { exact: true }).fill('0')
    await page.getByRole('link', { name: 'Download itinerary PDF', exact: true }).waitFor({ timeout: 30000 })
  } finally { await browser.close() }
})

test('Travel/Leisure days follow nights, return trips update copy, and optional hotel names override category defaults', async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  try {
    const page = await browser.newPage()
    page.on('dialog', dialog => dialog.accept())
    await setup(page)
    await page.goto(`${origin}/admin/panel/itineraries`)
    await page.getByLabel('Guest name', { exact: true }).fill('Manmohan Singh')
    await page.getByLabel('Rooms per night', { exact: true }).fill('2')
    await page.getByLabel('Number of days', { exact: true }).fill('5')
    await page.getByLabel('Day 2 destination').selectOption('Sonamarg')
    assert.deepEqual(await page.getByLabel('Day 2 overnight').locator('option').allTextContents(), ['Sonamarg', 'Srinagar'])
    await page.getByLabel('Day 2 overnight').selectOption('Srinagar')
    assert.match(await page.getByLabel('Day 2 title', { exact: true }).inputValue(), /Srinagar to Sonamarg - Return to Srinagar/)
    assert.match(await page.getByLabel('Day 2 description').inputValue(), /return to Srinagar for the night/)
    assert.match(await page.getByLabel('Day 2 sightseeing (one per line, up to 5)').inputValue(), /Sind River/)
    assert.doesNotMatch(await page.getByLabel('Day 2 sightseeing (one per line, up to 5)').inputValue(), /Dal Lake/)
    await page.getByLabel('Day 2 stay type').selectOption('Houseboat')
    assert.equal(await page.getByLabel('Srinagar houseboat name (optional)', { exact: true }).getAttribute('placeholder'), 'Premium houseboat')
    await page.getByLabel('Srinagar houseboat name (optional)', { exact: true }).fill('Chosen houseboat')
    assert.equal(await page.getByText('Chosen houseboat', { exact: true }).count(), 1)
    await page.getByLabel('Srinagar houseboat name (optional)', { exact: true }).fill('')
    await page.getByLabel('Day 3 type').selectOption('Leisure')
    assert.equal(await page.getByLabel('Day 3 destination').inputValue(), 'Srinagar')
    assert.equal(await page.getByLabel('Day 3 destination').isDisabled(), true)
    assert.match(await page.getByLabel('Day 3 title', { exact: true }).inputValue(), /Leisure day in Srinagar/)
    await page.getByLabel('Day 2 overnight').selectOption('Sonamarg')
    assert.equal(await page.getByLabel('Day 2 stay type').inputValue(), 'Hotel')
    assert.equal(await page.getByLabel('Day 3 destination').inputValue(), 'Sonamarg')
    assert.equal(await page.getByLabel('Day 3 overnight').inputValue(), 'Sonamarg')
    assert.match(await page.getByLabel('Day 3 title', { exact: true }).inputValue(), /Leisure day in Sonamarg/)
    await page.getByLabel('Day 2 overnight').selectOption('Srinagar')
    const generic = page.getByRole('checkbox', { name: 'Srinagar: use package category by default', exact: true })
    assert.equal(await generic.isChecked(), true)
    const stays = page.getByRole('group', { name: /Srinagar ·.*nights?/ })
    assert.equal(await stays.getByText('Premium hotel', { exact: true }).count(), 1)
    await page.getByLabel('Srinagar hotel name (optional)', { exact: true }).fill('Hotel The Olive')
    assert.equal(await generic.isChecked(), false)
    assert.equal(await stays.getByText('Hotel The Olive', { exact: true }).count(), 1)
    await generic.check()
    assert.equal(await stays.getByText('Premium hotel', { exact: true }).count(), 1)
    await page.getByLabel('Package tier').selectOption('luxury')
    assert.equal(await stays.getByText('Luxury hotel', { exact: true }).count(), 1)
    await page.getByLabel('Srinagar hotel name (optional)', { exact: true }).fill('')
    await page.getByLabel('Day 2 stay type').selectOption('Houseboat')
    assert.equal(await page.getByText('Luxury houseboat', { exact: true }).count(), 1)
    assert.equal(await page.getByLabel('Day 5 type').inputValue(), 'Travel')
    assert.equal(await page.getByLabel('Day 5 type').isDisabled(), true)
    const downloadLink = page.getByRole('link', { name: 'Download itinerary PDF', exact: true })
    await downloadLink.waitFor({ timeout: 30000 })
    for (const width of [320, 390, 820, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
    }
  } finally { await browser.close() }
})
