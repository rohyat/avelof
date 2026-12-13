import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chromium } from 'playwright'

const origin = process.env.AVELOF_HOTEL_TEST_URL || 'http://127.0.0.1:8792'

async function assertContrast(page, selectors) {
  for (const selector of selectors) {
    const locator = page.locator(selector).first()
    assert.ok(await locator.isVisible(), `${selector} should be visible`)
    const result = await locator.evaluate((element) => {
      const rgb = (color) => color.match(/[\d.]+/g).map(Number)
      const luminance = (color) => color.slice(0, 3).map((value) => {
        const channel = value / 255
        return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
      }).reduce((sum, channel, index) => sum + channel * [0.2126, 0.7152, 0.0722][index], 0)
      const foreground = rgb(getComputedStyle(element).color)
      let backgroundElement = element
      while (backgroundElement && rgb(getComputedStyle(backgroundElement).backgroundColor)[3] === 0) backgroundElement = backgroundElement.parentElement
      const background = rgb(getComputedStyle(backgroundElement).backgroundColor)
      const a = luminance(foreground)
      const b = luminance(background)
      return { ratio: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05), foreground, background }
    })
    assert.ok(result.ratio >= 4.5, `${selector}: contrast ${result.ratio.toFixed(2)} (${result.foreground} on ${result.background})`)
  }
}

test('trip enquiry remains readable in dark mode across choices and errors', async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
  try {
    await page.addInitScript(() => localStorage.setItem('avelof:theme', 'dark'))
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto(`${origin}/kashmir-trip-enquiry`)
    await page.getByRole('heading', { name: 'Select your travel date.' }).waitFor()
    await page.getByRole('link', { name: 'Send your requirements on WhatsApp' }).click()
    await assertContrast(page, ['.wa-trip h1', '.wa-trip-intro', '.wa-trip-error', '.wa-trip-month', '.wa-trip-traveller-row strong', '.wa-trip-traveller-row span', '.wa-trip-counter output', '.wa-trip-child-note', '.wa-trip-place-card-name', '.wa-trip-place-card-status', '.wa-trip-stay-body strong', '.wa-trip-stay-body > span:not(.wa-trip-features)', '.wa-trip-stars', '.wa-trip-badge', '.wa-trip-features span', '.wa-trip-caption', '.wa-trip-caption summary', '.wa-trip-footer'])
    await page.locator('.wa-trip-month').first().click()
    await page.locator('.wa-trip-place-card').filter({ hasText: 'Gulmarg' }).click()
    await page.getByRole('button', { name: /Premium A premium feel/ }).click()
    await assertContrast(page, ['.wa-trip-month.selected', '.wa-trip-place-card.selected .wa-trip-place-card-name', '.wa-trip-place-card.selected .wa-trip-place-card-status', '.wa-trip-stay.selected strong', '.wa-trip-stay.selected .wa-trip-stars', '.wa-trip-option strong', '.wa-trip-option small', '.wa-trip-summary', '.wa-trip-whatsapp'])
    await page.getByRole('button', { name: /I have exact dates/ }).click()
    await assertContrast(page, ['.wa-trip-exact.selected', '.wa-trip-exact span', '.wa-trip-fields label', '.wa-trip-fields input'])
    await page.getByRole('switch', { name: 'Dark mode' }).click()
    assert.equal(await page.locator('.wa-trip').evaluate((element) => getComputedStyle(element).backgroundColor), 'rgb(247, 245, 239)')
  } finally { await browser.close() }
})

test('hotel registration text, help and validation remain readable in dark mode', async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
  try {
    await page.addInitScript(() => localStorage.setItem('avelof:theme', 'dark'))
    await page.route('**/api/pricing', (route) => route.fulfill({ json: { discountPercent: 23, version: 1 } }))
    await page.goto(`${origin}/register-hotel`)
    await page.locator('input[name="name"]').focus()
    await page.locator('input[name="name"]').blur()
    await assertContrast(page, ['.registration-required-note', '.registration-required-note span', '.registration-section-heading > span', '.registration-section-heading h2', '.registration-section-heading p', 'label:has(input[name="phone"]) small', '#hotel-area-help', '.hotel-room-types > small', '.registration-extra-bed small', '.photo-upload-field small', '.registration-field-error', '.number-stepper button:not(:disabled)'])
  } finally { await browser.close() }
})
