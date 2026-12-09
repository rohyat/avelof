import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { test } from 'node:test'
import { changeArrivalPlan, createItineraryDraft, resizeItinerary, updateDayPlan } from '../src/data/itineraryBuilder.ts'
import { buildEditableItineraryPdf } from '../src/services/builderItineraryPdf.ts'

const payment = { accountName: 'Test Owner', bankName: 'HDFC', accountNumber: '123456789012', ifsc: 'TEST0123456', upiId: 'test@example' }
const fresh = () => ({ ...createItineraryDraft(), guestName: 'Test Guest', roomsPerNight: 1, roomTypes: ['Double'], roomExtraBeds: [false] })

test('leisure days suggest relevant sights and follow the previous overnight location', () => {
  let draft = resizeItinerary(fresh(), 4)
  draft = updateDayPlan(draft, 1, { dayType: 'Leisure' })
  assert.deepEqual(draft.days[1].bullets, ['Dal Lake', 'Mughal gardens', 'Pari Mahal', 'Old city & Hazratbal', 'Tulip Garden (seasonal)'])
  assert.match(draft.days[1].detail, /subject to time and access/i)
  draft = updateDayPlan(draft, 1, { dayType: 'Travel', destination: 'Sonamarg', overnight: 'Sonamarg' })
  draft = updateDayPlan(draft, 2, { dayType: 'Leisure' })
  assert.deepEqual(draft.days[2].bullets, ['Thajiwas area', 'Sind River', 'Sonamarg meadow'])
  assert.doesNotMatch(draft.days[2].bullets.join(' '), /Zoji|trekking/i)
  draft = updateDayPlan(draft, 2, { bullets: ['Guest-selected activity'] })
  assert.deepEqual(draft.days[2].bullets, ['Guest-selected activity'])
  draft = updateDayPlan(draft, 1, { destination: 'Pahalgam', overnight: 'Pahalgam' })
  assert.deepEqual(draft.days[2].bullets, ['Aru Valley', 'Betaab Valley', 'Chandanwari', 'Baisaran', 'Lidder River'])
  draft = updateDayPlan(draft, 1, { destination: 'Gulmarg', overnight: 'Gulmarg' })
  assert.ok(draft.days[2].bullets.includes('Gulmarg Gondola'))
  assert.ok(draft.days[2].bullets.includes('Gulmarg meadow'))
  draft = changeArrivalPlan(resizeItinerary(fresh(), 3), 'Jammu')
  draft = updateDayPlan(draft, 1, { dayType: 'Leisure' })
  assert.deepEqual(draft.days[1].bullets, ['Raghunath Temple', 'Bahu Fort', 'Bagh-e-Bahu'])
})

test('three typical days share a page without losing route, sights or overnight text', async () => {
  let draft = resizeItinerary(fresh(), 4)
  draft = updateDayPlan(draft, 1, { destination: 'Sonamarg', overnight: 'Srinagar' })
  draft = updateDayPlan(draft, 2, { destination: 'Gulmarg', overnight: 'Srinagar' })
  const originalFetch = globalThis.fetch
  globalThis.fetch = async path => new Response(await readFile(new URL(`../public${path}`, import.meta.url)))
  try {
    const pdf = await buildEditableItineraryPdf(draft, [], undefined, payment)
    const dayPages = pdf.internal.pages.slice(1).map(page => page.join('\n')).filter(page => page.includes('YOUR DAY-BY-DAY JOURNEY'))
    assert.ok(dayPages[0].includes('Arrive in Srinagar'))
    assert.ok(dayPages[0].includes('Srinagar to Sonamarg'))
    assert.ok(dayPages[0].includes('Srinagar to Gulmarg'))
    for (const sight of [...draft.days[1].bullets, ...draft.days[2].bullets]) assert.ok(dayPages[0].includes(sight), sight)
    assert.equal((dayPages[0].match(/OVERNIGHT/g) ?? []).length, 3)
    if (process.env.AVELOF_LEISURE_TEST_PDF) await writeFile(process.env.AVELOF_LEISURE_TEST_PDF, Buffer.from(pdf.output('arraybuffer')))
  } finally { globalThis.fetch = originalFetch }
})

test('long custom day text expands onto additional pages instead of being clipped', async () => {
  let draft = resizeItinerary(fresh(), 4)
  draft = updateDayPlan(draft, 1, { destination: 'Sonamarg', overnight: 'Sonamarg' })
  draft = updateDayPlan(draft, 2, { dayType: 'Leisure' })
  draft = updateDayPlan(draft, 2, {
    detail: 'Enjoy mountain scenery and a relaxed visit at your own pace. '.repeat(8),
    bullets: ['Thajiwas area', 'Sind River', 'Sonamarg meadow', 'A guest-selected scenic stop', 'Another guest-selected stop'],
  })
  const originalFetch = globalThis.fetch
  globalThis.fetch = async path => new Response(await readFile(new URL(`../public${path}`, import.meta.url)))
  try {
    const pdf = await buildEditableItineraryPdf(draft, [], undefined, payment)
    const dayPages = pdf.internal.pages.slice(1).map(page => page.join('\n')).filter(page => page.includes('YOUR DAY-BY-DAY JOURNEY'))
    assert.ok(dayPages.length > 1)
    assert.ok(dayPages.some(page => page.includes('Another guest-selected stop') && page.includes('OVERNIGHT / Sonamarg')))
  } finally { globalThis.fetch = originalFetch }
})
