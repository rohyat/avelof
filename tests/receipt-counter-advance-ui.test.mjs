import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chromium } from 'playwright'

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
