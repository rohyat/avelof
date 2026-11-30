import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'

const migration = readFileSync(new URL('../migrations/0030_reclassify_kashmir_hotel_categories.sql', import.meta.url), 'utf8')
const hotels = [
  ['AVELOF_HTL_10024SRG', 'Premium', 'Classic - 3-star'],
  ['AVELOF_HTL_10021SRG', 'Deluxe', 'Comfort - 2-star'],
  ['AVELOF_HTL_10019SRG', 'Premium Plus', 'Premium - 3-star'],
  ['AVELOF_HTL_10018SRG', 'Premium Plus', 'Premium - 3-star'],
  ['AVELOF_HTL_10017SRG', 'Deluxe', 'Comfort - 2-star'],
  ['AVELOF_HTL_10016SRG', 'Premium', 'Comfort - 2-star'],
  ['AVELOF_HTL_10014SRG', 'Premium Plus', 'Premium - 3-star'],
  ['AVELOF_HTL_10012SRG', 'Deluxe', 'Comfort - 2-star'],
  ['AVELOF_HTL_10010SRG', 'Premium', 'Comfort - 2-star'],
  ['AVELOF_HTL_10009SRG', 'Premium', 'Classic - 3-star'],
  ['AVELOF_HTL_10004SRG', 'Deluxe', 'Comfort - 2-star'],
  ['AVELOF_HTL_10003SRG', 'Premium', 'Classic - 3-star'],
  ['AVELOF_HTL_10023GLM', 'Premium', 'Classic - 3-star'],
  ['AVELOF_HTL_10022GLM', 'Premium', 'Classic - 3-star'],
  ['AVELOF_HTL_10013GLM', 'Deluxe', 'Comfort - 2-star'],
  ['AVELOF_HTL_10020PHL', 'Premium', 'Classic - 3-star'],
  ['AVELOF_HTL_10011PHL', 'Deluxe', 'Comfort - 2-star'],
  ['AVELOF_HTL_10008PHL', 'Premium', 'Classic - 3-star'],
  ['AVELOF_HTL_10007PHL', 'Deluxe', 'Comfort - 2-star'],
  ['AVELOF_HTL_10006PHL', 'Premium', 'Premium - 3-star'],
]

test('category migration updates only the 20 approved category fields and is repeat-safe', () => {
  const database = new DatabaseSync(':memory:')
  try {
    database.exec('CREATE TABLE hotel_registrations (hotel_id TEXT PRIMARY KEY, details_json TEXT NOT NULL, version INTEGER NOT NULL, updated_at TEXT NOT NULL, status TEXT NOT NULL)')
    for (const [hotelId, oldCategory] of hotels) {
      database.prepare('INSERT INTO hotel_registrations VALUES (?, ?, 4, ?, ?)')
        .run(hotelId, JSON.stringify({ category: oldCategory, name: hotelId, price: 2500 }), 'old-timestamp', 'approved')
    }
    database.prepare('INSERT INTO hotel_registrations VALUES (?, ?, 2, ?, ?)')
      .run('AVELOF_HTL_UNRELATED', JSON.stringify({ category: 'Deluxe', name: 'Do not change', price: 5000 }), 'keep-timestamp', 'approved')

    database.exec(migration)

    for (const [hotelId, oldCategory, newCategory] of hotels) {
      const row = database.prepare('SELECT details_json, version, updated_at FROM hotel_registrations WHERE hotel_id = ?').get(hotelId)
      assert.deepEqual(JSON.parse(row.details_json), { category: newCategory, name: hotelId, price: 2500 })
      assert.equal(row.version, 5)
      assert.notEqual(row.updated_at, 'old-timestamp')
      assert.ok(oldCategory)
    }
    const unrelated = database.prepare('SELECT details_json, version, updated_at FROM hotel_registrations WHERE hotel_id = ?').get('AVELOF_HTL_UNRELATED')
    assert.deepEqual(JSON.parse(unrelated.details_json), { category: 'Deluxe', name: 'Do not change', price: 5000 })
    assert.equal(unrelated.version, 2)
    assert.equal(unrelated.updated_at, 'keep-timestamp')

    database.exec(migration)
    assert.equal(database.prepare('SELECT version FROM hotel_registrations WHERE hotel_id = ?').get(hotels[0][0]).version, 5)
  } finally {
    database.close()
  }
})