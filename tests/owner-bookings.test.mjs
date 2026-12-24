import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createRequire } from 'node:module'
import { chromium } from 'playwright'

const origin = process.env.AVELOF_HOTEL_TEST_URL || 'http://127.0.0.1:8792'
const requireFromExcel = createRequire(import.meta.resolve('write-excel-file/browser'))
const { unzipSync, strFromU8 } = requireFromExcel('fflate')

async function downloadBytes(download) {
  const chunks = []
  for await (const chunk of await download.createReadStream()) chunks.push(chunk)
  return Buffer.concat(chunks)
}

test('owner can create, view by date and edit a booking with calculated balances', async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  const page = await browser.newPage({ viewport: { width: 390, height: 900 } })
  let saved
  let fail = true
  let exportFailure = false
  const exports = []
  await page.route('**/api/hotels*', route => route.fulfill({ json: { hotels: [], total: 0, page: 1, pageSize: 25 } }))
  await page.route('**/api/pricing*', route => route.fulfill({ json: { discountPercent: 23, version: 1 } }))
  await page.route('**/api/owner-bookings', route => {
    const body = route.request().postDataJSON()
    if (body.action === 'list') return route.fulfill({ json: { bookings: saved && (!body.date || body.date >= saved.startDate && body.date <= saved.endDate) ? [saved] : [], total: saved && (!body.date || body.date >= saved.startDate && body.date <= saved.endDate) ? 1 : 0, page: body.page, pageSize: 25, summary: { sales: 0, hotelCost: 0, cabCost: 0, extraCharges: 0, charges: 0, profit: 0 }, partners: { hotels: [], vehicles: [] } } })
    if (body.action === 'export') {
      exports.push(body)
      return exportFailure ? route.fulfill({ status: 503, json: { error: 'Export database unavailable' } }) : route.fulfill({ json: { bookings: [saved] } })
    }
    if (fail) { fail = false; return route.fulfill({ status: 503, json: { error: 'Test database unavailable' } }) }
    saved = { ...body, version: body.version === undefined ? 0 : body.version + 1, createdAt: '2027-01-01', updatedAt: '2027-01-01' }
    return route.fulfill({ status: 200, json: { booking: saved } })
  })
  try {
    await page.goto(`${origin}/admin/panel/bookings`)
    await page.getByRole('button', { name: 'Add booking' }).click()
    const form = page.locator('.booking-editor')
    await form.getByLabel('Booking ID').fill('BK-42')
    await form.getByLabel('Guest name').fill('Test Guest')
    await form.getByLabel('Guest phone').fill('9876543210')
    await form.getByRole('combobox', { name: /^Vehicle/ }).selectOption({ label: 'Toyota Innova' })
    await form.getByLabel('Start date').fill('2027-01-05')
    await form.getByLabel('End date').fill('2027-01-07')
    const days = form.locator('.booking-day')
    for (const [index, place] of [[0, 'Srinagar'], [1, 'Gulmarg'], [2, 'Srinagar']]) {
      await days.nth(index).getByLabel('Day type').selectOption('Travel')
      await days.nth(index).getByLabel('Destination').selectOption(place)
    }
    await form.getByLabel('Location · 2027-01-05').selectOption({ label: 'Gulmarg' })
    await form.getByLabel('Hotel · 2027-01-05').fill('Sample Hotel')
    await form.getByLabel('Hotel total (₹) · 2027-01-05').fill('12000.50')
    await form.getByLabel('Paid to hotel (₹) · 2027-01-05').fill('2000.25')
    await form.getByLabel('Location · 2027-01-06').selectOption({ label: 'Gulmarg' })
    await form.getByLabel('Hotel · 2027-01-06').fill('Sample Hotel')
    await form.getByLabel('Hotel total (₹) · 2027-01-06').fill('0')
    await form.getByLabel('Paid to hotel (₹) · 2027-01-06').fill('0')
    await form.getByLabel('Booking total (₹)').fill('50000.50')
    await form.getByLabel('Guest paid (₹)').fill('10000.25')
    await form.getByLabel('Union cabs included').check()
    await form.getByLabel('Union cab price (₹)').fill('300')
    assert.match(await form.innerText(), /Hotel balance: ₹10,000.25/)
    assert.match(await form.innerText(), /Guest balance: ₹40,000.25/)
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
    }
    await form.getByRole('button', { name: 'Save booking' }).click()
    await page.getByRole('alert').filter({ hasText: 'Test database unavailable' }).waitFor()
    assert.equal(await form.getByLabel('Guest name').inputValue(), 'Test Guest')
    await form.getByRole('button', { name: 'Save booking' }).click()
    await page.getByText('Booking saved.', { exact: true }).waitFor()
    assert.equal(saved.total, 5000050)
    assert.equal(saved.unionCabTotal, 30000)
    assert.equal(saved.stays[0].paid, 200025)
    assert.equal(saved.stays[0].place, 'Gulmarg')
    assert.match(await page.locator('.booking-identity').innerText(), /Booking ID\s+BK-42\s+Guest\s+Test Guest/)
    await page.getByLabel('Daily overview').fill('2027-01-06')
    await page.getByRole('button', { name: 'Show day' }).click()
    await page.getByText('Day 2:', { exact: false }).waitFor()
    assert.match(await page.locator('.booking-record').innerText(), /Travel: Gulmarg.*Sample Hotel \(Gulmarg\)/)
    assert.match(await page.locator('.booking-record').innerText(), /Hotel total: ₹12,000.50 · Paid: ₹2,000.25 · Balance: ₹10,000.25/)
    await page.locator('.booking-record summary').click()
    assert.match(await page.locator('.booking-record').innerText(), /Balance: ₹40,000.25/)
    let downloadPromise = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Download matching Excel' }).click()
    const excel = await downloadPromise
    assert.match(excel.suggestedFilename(), /\.xlsx$/)
    assert.deepEqual(exports.at(-1), { action: 'export', search: '', date: '2027-01-06' })
    const archive = unzipSync(await downloadBytes(excel))
    const workbook = strFromU8(archive['xl/workbook.xml'])
    for (const sheet of ['Bookings', 'Daily itinerary', 'Hotel stays']) assert.ok(workbook.includes(sheet), sheet)
    const worksheets = Object.entries(archive).filter(([name]) => /^xl\/worksheets\/sheet\d+\.xml$/.test(name)).map(([, bytes]) => strFromU8(bytes)).join('\n')
    const allXml = Object.entries(archive).filter(([name]) => name.endsWith('.xml')).map(([, bytes]) => strFromU8(bytes)).join('\n')
    for (const text of ['Test Guest', 'Travel: Gulmarg', 'Sample Hotel', 'Hotel place', 'Gulmarg', '40000.25', '10000.25']) assert.ok(allXml.includes(text), text)
    assert.doesNotMatch(worksheets, /<f(?:\s|>)/, 'User-supplied strings are not spreadsheet formulas')
    downloadPromise = page.waitForEvent('download', { timeout: 10000 })
    await page.getByRole('button', { name: 'Download booking PDF' }).click()
    const pdf = await downloadPromise.catch(async error => {
      const alert = await page.getByRole('alert').allTextContents()
      throw new Error(`PDF download failed: ${alert.join(' ') || error.message}`)
    })
    assert.match(pdf.suggestedFilename(), /\.pdf$/)
    assert.ok((await downloadBytes(pdf)).subarray(0, 5).equals(Buffer.from('%PDF-')))
    assert.deepEqual(exports.at(-1), { action: 'export', search: '', date: '', id: saved.id })
    exportFailure = true
    await page.getByRole('button', { name: 'Download matching PDF' }).click()
    await page.getByRole('alert').filter({ hasText: 'Export database unavailable' }).waitFor()
    assert.equal(await page.getByText('Download started', { exact: false }).count(), 0)
    exportFailure = false
    await page.getByRole('button', { name: 'Edit', exact: true }).click()
    assert.equal(await form.getByLabel('Location · 2027-01-05').inputValue(), 'Gulmarg')
    await form.getByLabel('Location · 2027-01-05').selectOption({ label: 'Srinagar' })
    await form.getByLabel('Guest paid (₹)').fill('15000.25')
    await form.getByRole('button', { name: 'Save booking' }).click()
    await page.getByText('Booking saved.', { exact: true }).waitFor()
    assert.equal(saved.version, 1)
    assert.equal(saved.paid, 1500025)
    assert.equal(saved.stays[0].place, 'Srinagar')
  } finally { await browser.close() }
})

test('owner bookings do not show private data when signed out', async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  const page = await browser.newPage()
  await page.route('**/api/owner-bookings', route => route.fulfill({ status: 401, json: { error: 'Please sign in.' } }))
  try {
    await page.goto(`${origin}/admin/panel/bookings`)
    await page.getByText('Owner sign-in', { exact: true }).waitFor()
    assert.equal(await page.getByRole('button', { name: 'Add booking' }).count(), 0)
  } finally { await browser.close() }
})
