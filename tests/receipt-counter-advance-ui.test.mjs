import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chromium } from 'playwright'
import { business } from '../src/config.ts'

test('owner can increase the shared counter but not lower it', async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  try {
    const page = await browser.newPage()
    let next = 1053
    await page.route('**/api/itineraries*', route => route.fulfill({ json: { authorized: true, storage: false } }))
    await page.route('**/api/receipt-sequence', route => {
      if (route.request().method() === 'PATCH') next = route.request().postDataJSON().sequence
      return route.fulfill({ json: { sequence: next } })
    })
    await page.goto(`${process.env.AVELOF_HOTEL_TEST_URL || 'http://127.0.0.1:8792'}/admin/panel/payments`)
    await page.waitForFunction(() => document.querySelector('input[aria-label="Receipt number"]')?.value.includes('1053'))
    await page.getByText('Increase the shared next receipt number').click()
    const input = page.getByLabel('New next receipt number')
    await input.fill('1052')
    await page.getByRole('button', { name: 'Update next receipt number' }).click()
    await page.getByText('Enter a whole number higher than the current next receipt number.').waitFor()
    assert.equal(next, 1053)
    await input.fill('1060')
    page.once('dialog', dialog => dialog.accept())
    await page.getByRole('button', { name: 'Update next receipt number' }).click()
    await page.getByText('Shared next receipt number updated to 1060.').waitFor()
    assert.match(await page.getByLabel('Receipt number', { exact: true }).inputValue(), /1060$/)
  } finally { await browser.close() }
})

test('editable and automatic receipt numbers reserve correctly in local D1', { skip: !process.env.AVELOF_GUEST_INTEGRATION_URL }, async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 900 } })
    const origin = process.env.AVELOF_GUEST_INTEGRATION_URL
    await page.goto(`${origin}/admin/panel`)
    await page.getByLabel('Username').fill(business.phone)
    await page.getByLabel('Password').fill('123456789012345678901234567890123456789012345678')
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    await page.getByRole('navigation', { name: 'Owner sections' }).waitFor()
    await page.goto(`${origin}/admin/panel/payments`)
    await page.getByLabel('Receipt date').fill('2026-12-19')
    await page.getByLabel('Guest name', { exact: true }).fill('Local Receipt Test')
    await page.getByLabel('Guest phone number').fill('9876543210')
    await page.getByLabel('Trip / package').fill('Local test trip')
    await page.getByLabel('Total payment (INR)').fill('5000')
    const number = page.getByLabel('Receipt number', { exact: true })
    await page.waitForFunction(() => Number(document.querySelector('input[aria-label="Receipt number"]')?.value) >= 1052)
    const chosen = Number(await number.inputValue()) + 1
    await number.fill(String(chosen))
    page.once('dialog', dialog => dialog.accept())
    await page.getByRole('button', { name: 'Generate payment receipt' }).click()
    await page.getByRole('status').filter({ hasText: `Receipt ready: AVELOF-2026-${chosen}.pdf` }).waitFor()
    page.once('dialog', dialog => dialog.accept())
    await page.getByRole('button', { name: 'New payment receipt' }).click()
    await page.getByLabel('Guest name', { exact: true }).fill('Automatic Receipt Test')
    await page.getByLabel('Guest phone number').fill('9876543210')
    await page.getByLabel('Trip / package').fill('Local test trip')
    await page.getByLabel('Total payment (INR)').fill('5000')
    await page.waitForFunction(expected => document.querySelector('input[aria-label="Receipt number"]')?.value === String(expected), chosen + 1)
    const automaticReservation = page.waitForResponse(response => response.url().endsWith('/api/receipt-sequence') && response.request().method() === 'POST')
    await page.getByRole('button', { name: 'Generate payment receipt' }).click()
    const automaticResponse = await automaticReservation
    assert.equal(automaticResponse.status(), 200, await automaticResponse.text())
    await page.getByRole('status').filter({ hasText: `Receipt ready: AVELOF-2026-${chosen + 1}.pdf` }).waitFor()
  } finally { await browser.close() }
})
