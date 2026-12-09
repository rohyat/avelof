import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chromium } from 'playwright'

test('builder displays and totals the current vehicle and Gondola rates', async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  try {
    const page = await browser.newPage()
    await page.route('**/api/itineraries*', route => route.fulfill({ json: { authorized: true, storage: false } }))
    await page.route('**/api/hotels*', route => route.fulfill({ json: { hotels: [], total: 0, page: 1, pageSize: 25 } }))
    await page.route('**/api/pricing*', route => route.fulfill({ json: { discountPercent: 23, version: 1 } }))
    await page.goto(`${process.env.AVELOF_HOTEL_TEST_URL || 'http://127.0.0.1:8792'}/admin/panel/itineraries`)
    await page.locator('.itinerary-package-checklist summary').click()
    await page.getByRole('checkbox', { name: 'Pahalgam union cabs for Aru Valley, Betaab Valley and Chandanwari', exact: true }).check()
    await page.getByRole('checkbox', { name: 'Chain vehicles from Tangmarg to Gulmarg', exact: true }).check()
    assert.match(await page.locator('.itinerary-price-tile-active').innerText(), /Total: INR 5,700/)
    await page.getByRole('checkbox', { name: 'Gulmarg Gondola tickets', exact: true }).check()
    await page.getByRole('checkbox', { name: 'Phase 1 (INR 800 per person)', exact: true }).check()
    assert.match(await page.locator('.itinerary-price-tile-active').innerText(), /Total: INR 7,300/)
    await page.getByRole('checkbox', { name: 'Phase 1 & 2 (INR 1,800 total per person)', exact: true }).check()
    assert.match(await page.locator('.itinerary-price-tile-active').innerText(), /Total: INR 9,300/)
  } finally { await browser.close() }
})
