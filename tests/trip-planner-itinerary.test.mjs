import assert from 'node:assert/strict'
import { test } from 'node:test'
import { classicDefaultPlaceIds, comfortDefaultPlaceIds, defaultOvernightLocation, defaultPlaceIdsForDays, isDefaultPlaceSelection, itineraryStops, overnightOptions } from '../src/data/tripPlannerItinerary.ts'

test('five- and six-day plans start with the matching package locations and itinerary', () => {
  assert.deepEqual(defaultPlaceIdsForDays(5), comfortDefaultPlaceIds)
  assert.deepEqual(defaultPlaceIdsForDays(6), classicDefaultPlaceIds)
  assert.deepEqual(itineraryStops(comfortDefaultPlaceIds, 5, 'comfort'), ['srinagar', 'gulmarg', 'pahalgam', 'srinagar'])
  assert.deepEqual(itineraryStops(classicDefaultPlaceIds, 6), ['srinagar', 'sonamarg', 'gulmarg', 'pahalgam', 'srinagar'])
  assert.equal(defaultOvernightLocation('gulmarg', 5, 'comfort'), 'srinagar')
  assert.equal(defaultOvernightLocation('gulmarg', 6), 'gulmarg')
  assert.equal(defaultOvernightLocation('pahalgam', 6), 'pahalgam')
})

test('a replaced Sonamarg excursion stays in the Srinagar-starting day-trip slot', () => {
  const customized = ['srinagar', 'doodhpathri', 'gulmarg', 'pahalgam']
  assert.deepEqual(itineraryStops(customized, 6), ['srinagar', 'doodhpathri', 'gulmarg', 'pahalgam', 'srinagar'])
  assert.deepEqual(overnightOptions('doodhpathri', 'gulmarg'), ['srinagar'])
  assert.deepEqual(overnightOptions('sonamarg', 'gulmarg'), ['srinagar'])
})

test('both Gulmarg-Pahalgam directions keep nights at the visited valleys', () => {
  assert.deepEqual(itineraryStops(comfortDefaultPlaceIds, 5, 'gulmarg-pahalgam'), ['srinagar', 'gulmarg', 'pahalgam', 'srinagar'])
  assert.deepEqual(itineraryStops(comfortDefaultPlaceIds, 5, 'pahalgam-gulmarg'), ['srinagar', 'pahalgam', 'gulmarg', 'srinagar'])
  assert.deepEqual(itineraryStops(classicDefaultPlaceIds, 6, 'pahalgam-gulmarg'), ['srinagar', 'sonamarg', 'pahalgam', 'gulmarg', 'srinagar'])
  assert.deepEqual(overnightOptions('gulmarg'), ['srinagar', 'gulmarg'])
  assert.deepEqual(overnightOptions('pahalgam'), ['srinagar', 'pahalgam'])
  assert.deepEqual(overnightOptions('pahalgam', undefined, 'gulmarg'), ['pahalgam'])
  assert.deepEqual(overnightOptions('gulmarg', undefined, 'pahalgam'), ['gulmarg'])
  assert.equal(defaultOvernightLocation('gulmarg', 5, 'gulmarg-pahalgam'), 'gulmarg')
  assert.equal(defaultOvernightLocation('pahalgam', 6), 'pahalgam')
})

test('only untouched package defaults are replaced when trip length changes', () => {
  assert.equal(isDefaultPlaceSelection(['pahalgam', 'srinagar', 'gulmarg']), true)
  assert.equal(isDefaultPlaceSelection(['srinagar', 'doodhpathri', 'gulmarg', 'pahalgam']), false)
})