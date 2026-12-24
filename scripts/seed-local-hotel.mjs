// Local development only: writes one approved sample hotel (with one stored photo) to local D1.
// Run with: npm run db:seed:local
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'

const hotelId = '5f6c2a1e-3b7d-4e8a-9c1f-2d3e4f5a6b7c'
const photoId = '8a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d'
const photoKey = `hotels/${hotelId}/${photoId}/0.jpg`
const photoFile = 'public/images/destinations/manasbal-lake.jpg'

const bytes = readFileSync(photoFile)
if (bytes.length === 0 || bytes.length > 1048576 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
  throw new Error(`${photoFile} must be a JPEG of at most 1 MB`)
}

const sqlText = (value) => `'${String(value).replaceAll("'", "''")}'`
const details = {
  name: 'Local Test Hotel',
  location: 'Gulmarg',
  category: 'Premium',
  description: 'A sample local hotel for checking the registration and listing views on this computer.',
  price: 4200.5,
  mealPlan: 'Breakfast included',
  taxDetails: 'Taxes included',
  heating: 'Centralised heating',
  amenities: ['Wi-Fi', 'Parking'],
  highlights: ['Mountain views', 'Near the market'],
  roomTypes: ['Double room'],
  checkIn: '14:00',
  checkOut: '11:00',
  totalRooms: 12,
}

const sql = [
  `INSERT OR REPLACE INTO registration_photos (photo_key, content) VALUES (${sqlText(photoKey)}, X'${bytes.toString('hex')}');`,
  `INSERT OR REPLACE INTO hotel_registrations (id, hotel_id, phone, contact_name, details_json, photo_keys_json, status, version, owner_note, publication_consent, payload_hash, submitted_price, price) VALUES (${sqlText(hotelId)}, 'AVELOF_HTL_10001GUL', '9876543210', 'Local Test Owner', ${sqlText(JSON.stringify(details))}, ${sqlText(JSON.stringify([photoKey]))}, 'approved', 0, '', 1, 'local-seed-hotel', 4200.5, 4200.5);`,
].join('\n')

mkdirSync('.wrangler/tmp', { recursive: true })
const sqlFile = '.wrangler/tmp/seed-local-hotel.sql'
writeFileSync(sqlFile, sql)
execFileSync('npx', ['wrangler', 'd1', 'execute', 'DB', '--local', '--file', sqlFile], { stdio: 'inherit', shell: true })
