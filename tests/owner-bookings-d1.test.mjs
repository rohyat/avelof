import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chromium } from 'playwright'
import { createAdminSession, createBookingUnlock } from '../functions/_lib/enquiryAccess.ts'

const origin = process.env.AVELOF_BOOKINGS_D1_TEST_URL

test('booking survives reload using the isolated Pages and D1 service', { skip: !origin }, async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  const context = await browser.newContext()
  const env = { ENQUIRY_ACCESS_SECRET: 's'.repeat(40), ENQUIRY_ADMIN_CODE_HASH: 'a'.repeat(64) }
  await context.addCookies([
    { name: 'avelof_admin_local', value: await createAdminSession(env), url: origin },
    { name: 'avelof_bookings_local', value: await createBookingUnlock(env), url: origin },
  ])
  const page = await context.newPage()
  const reference = `TEST-${crypto.randomUUID()}`
  try {
    await page.goto(`${origin}/admin/panel/bookings`)
    await page.getByRole('button', { name: 'Add booking' }).click()
    const form = page.locator('.booking-editor')
    await form.getByLabel('Booking ID').fill(reference)
    await form.getByLabel('Guest name').fill('Integration Guest')
    await form.getByLabel('Guest phone').fill('9876543210')
    await form.getByLabel('Vehicle').selectOption({ label: 'Toyota Innova' })
    await form.getByLabel('Start date').fill('2099-06-01')
    await form.getByLabel('End date').fill('2099-06-02')
    await form.getByLabel('Day 1 · 2099-06-01').fill('Srinagar to Gulmarg')
    await form.getByLabel('Day 2 · 2099-06-02').fill('Return to Srinagar')
    await form.getByRole('button', { name: 'Add hotel stay' }).click()
    await form.getByLabel('Hotel name').fill('Integration Hotel')
    await form.getByLabel('Hotel place (optional)').fill('Gulmarg')
    await form.getByLabel('Check-in').fill('2099-06-01')
    await form.getByLabel('Check-out').fill('2099-06-02')
    await form.getByLabel('Hotel total (₹)').fill('12000')
    await form.getByLabel('Advance paid to hotel (₹)').fill('2000')
    await form.getByLabel('Booking total (₹)').fill('50000')
    await form.getByLabel('Guest paid (₹)').fill('10000')
    await form.getByRole('button', { name: 'Save booking' }).click()
    await page.getByText('Booking saved.', { exact: true }).waitFor()
    await page.reload()
    const record = page.locator('.booking-record').filter({ hasText: reference })
    await record.waitFor()
    await record.locator('summary').click()
    assert.match(await record.innerText(), /Integration Hotel \(Gulmarg\)/)
    assert.match(await record.innerText(), /Balance: ₹40,000.00/)
    await record.getByRole('button', { name: 'Edit' }).click()
    assert.equal(await form.getByLabel('Hotel place (optional)').inputValue(), 'Gulmarg')
    await form.getByLabel('Guest paid (₹)').fill('15000')
    await form.getByRole('button', { name: 'Save booking' }).click()
    await page.getByText('Booking saved.', { exact: true }).waitFor()
    await page.reload()
    await record.waitFor()
    await record.locator('summary').click()
    assert.match(await record.innerText(), /Balance: ₹35,000.00/)
  } finally { await context.close(); await browser.close() }
})
