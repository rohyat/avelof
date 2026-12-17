import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { createItineraryDraft, getActivityLabels, getPackagePricing, synchronizeActivityGuests } from '../src/data/itineraryBuilder.ts'
import { buildEditableItineraryPdf } from '../src/services/builderItineraryPdf.ts'

test('requested rates apply per vehicle and per guest, including saved drafts', () => {
  const draft = createItineraryDraft()
  draft.travellers = 2
  const union = draft.packageItems.find(item => item.id === 'pahalgam-union')
  const chain = draft.packageItems.find(item => item.id === 'chain-vehicle')
  const gondola = draft.packageItems.find(item => item.id === 'gondola')
  Object.assign(union, { included: true, pricePerUnit: 2500, quantity: 1 })
  Object.assign(chain, { included: true, pricePerUnit: 2700, quantity: 1, label: 'Changed vehicles in Gulmarg during bad weather' })
  Object.assign(gondola, { included: true, pricePerUnit: 900 })
  gondola.childOptions = gondola.childOptions.map(option => ({ ...option, price: 1000, selected: false }))
  const synced = synchronizeActivityGuests(draft)
  assert.equal(synced.packageItems.find(item => item.id === 'chain-vehicle').label, 'Chain vehicles from Tangmarg to Gulmarg during snowfall')
  assert.equal(synced.packageItems.find(item => item.id === 'gondola').childOptions[1].price, 1800)
  assert.equal(getPackagePricing(draft).activityTotal, 5700)
  gondola.childOptions[0].selected = true
  assert.equal(getPackagePricing(draft).activityTotal, 5700)
  gondola.childOptions[1].selected = true
  assert.equal(getPackagePricing(draft).activityTotal, 5700)
  gondola.childOptions[0].selected = false
  assert.equal(getPackagePricing(draft).activityTotal, 5700)
  assert.match(getActivityLabels(draft).join(', '), /Phase 1 & 2/)
  union.quantity = 2
  chain.quantity = 2
  assert.equal(getPackagePricing(draft).activityTotal, 11400)
})

test('PDF shows the combined price and included activities', async () => {
  const nativeFetch = globalThis.fetch
  globalThis.fetch = async path => new Response(await readFile(new URL(`../public${path}`, import.meta.url)))
  try {
    const draft = createItineraryDraft()
    Object.assign(draft, { guestName: 'Test Guest', roomsPerNight: 1, roomTypes: ['Double'], roomExtraBeds: [false] })
    for (const item of draft.packageItems) {
      if (['pahalgam-union', 'chain-vehicle', 'gondola'].includes(item.id)) item.included = true
      if (item.id === 'gondola') item.childOptions = item.childOptions.map(option => ({ ...option, selected: true }))
    }
    const pdf = await buildEditableItineraryPdf(draft, [])
    const output = pdf.internal.pages.slice(1).map(page => page.join('\n')).join('\n')
    assert.ok(output.includes('INR 5,700'))
    assert.ok(output.includes('Phase 1 & 2, Qty 2'))
    assert.ok(output.includes('Chain vehicles from Tangmarg to Gulmarg'))
  } finally { globalThis.fetch = nativeFetch }
})
