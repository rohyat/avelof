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
    await page.getByRole('checkbox', { name: 'Chain vehicles from Tangmarg to Gulmarg during snowfall', exact: true }).check()
    assert.match(await page.locator('.itinerary-price-tile-active').innerText(), /Total: INR 5,700/)
    await page.getByRole('checkbox', { name: 'Gulmarg Gondola tickets (subject to availability)', exact: true }).check()
    await page.getByRole('checkbox', { name: 'Phase 1 (INR 800 per person)', exact: true }).check()
    assert.match(await page.locator('.itinerary-price-tile-active').innerText(), /Total: INR 5,700/)
    assert.match(await page.locator('.itinerary-gondola-price-breakdown').innerText(), /Selected: Phase 1 · 2 tickets · INR 1,600 total, separate from the package price/)
    await page.getByRole('checkbox', { name: 'Phase 1 & 2 (INR 1,800 total per person)', exact: true }).check()
    assert.match(await page.locator('.itinerary-price-tile-active').innerText(), /Total: INR 5,700/)
    assert.match(await page.locator('.itinerary-gondola-price-breakdown').innerText(), /Phase 1: INR 800 per person/)
    assert.match(await page.locator('.itinerary-gondola-price-breakdown').innerText(), /Selected: Phase 1 & 2 · 2 tickets · INR 3,600 total, separate from the package price/)
  } finally { await browser.close() }
})
