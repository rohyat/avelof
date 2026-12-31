import { z } from 'zod'
import { hotelDetailsSchema } from '../../src/services/hotelSchema.ts'
import { heatingSystemsOf, hotelLocationCodes, hotelRoomTypeName, propertyTypeOf, stayIdPrefix, hotelPhotoCount, hotelPhotoDimension, hotelPhotoLimit } from '../../src/data/hotelRegistration.ts'
import { partnerStatusAccessCode } from '../../src/services/partnerAccessCode.ts'
import type { AccessEnv } from './enquiryAccess.ts'

export interface HotelEnv extends AccessEnv {}
export interface HotelRow {
  id: string; hotel_id: string; phone: string; contact_name: string;
  details_json: string; photo_keys_json: string; submitted_price: number; price: number;
  status: 'pending' | 'approved' | 'rejected'; version: number; owner_note: string;
  payload_hash: string; created_at: string; updated_at: string;
  latitude: number | null; longitude: number | null;
  average_rating?: number | null; review_count?: number;
}
export const hotelColumns = 'id, hotel_id, phone, contact_name, details_json, photo_keys_json, submitted_price, price, status, version, owner_note, payload_hash, created_at, updated_at, latitude, longitude'
export const legacyHotelId = (id: string) => `AVELOF_HTL_${id.replaceAll('-', '').toUpperCase()}`
export async function assignHotelId(DB: D1Database, row: HotelRow) {
  const details = hotelDetailsSchema.parse(JSON.parse(row.details_json))
  await DB.prepare('INSERT INTO hotel_reference_numbers (registration_id, legacy_hotel_id) SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM hotel_reference_numbers WHERE registration_id = ?)')
    .bind(row.id, legacyHotelId(row.id), row.id).run()
  await DB.prepare("UPDATE hotel_registrations SET hotel_id = ? || printf('%05d', (SELECT number + 10000 FROM hotel_reference_numbers WHERE registration_id = ?)) || ? WHERE id = ?")
    .bind(stayIdPrefix(propertyTypeOf(details)), row.id, hotelLocationCodes[details.location], row.id).run()
  return DB.prepare(`SELECT ${hotelColumns} FROM hotel_registrations WHERE id = ?`).bind(row.id).first<HotelRow>()
}
export async function resolveHotelId(DB: D1Database, hotelId: string) {
  return DB.prepare('SELECT hotel_id FROM hotel_registrations WHERE hotel_id = ? OR id = (SELECT registration_id FROM hotel_reference_numbers WHERE legacy_hotel_id = ?)')
    .bind(hotelId, hotelId).first<{ hotel_id: string }>()
}
export const photoKeys = (row: Pick<HotelRow, 'photo_keys_json'>) => z.array(z.string().regex(/^hotels\/[a-f0-9-]{36}\/[a-f0-9-]{36}\/[0-4]\.jpg$/)).min(1).max(hotelPhotoCount).parse(JSON.parse(row.photo_keys_json))
function hotelDetails(row: HotelRow) {
  const { latitude: _latitude, longitude: _longitude, gstPercent: _gstPercent, ...details } = hotelDetailsSchema.parse(JSON.parse(row.details_json))
  return {
    ...details, heatingSystems: heatingSystemsOf(details), hotColdAc: details.hotColdAc ?? heatingSystemsOf(details).includes('Hot & cold AC'),
    ...(row.latitude != null && row.longitude != null ? { latitude: row.latitude, longitude: row.longitude } : {}),
    id: row.id, hotelId: row.hotel_id, price: row.price,
    photos: photoKeys(row).map((_, index) => `/api/hotel-images/${row.id}/${index}`),
    averageRating: row.average_rating ?? null, reviewCount: row.review_count ?? 0,
  }
}
export const customerHotelRate = (price: number) => Math.ceil(Math.round(price * 100) * 150 / 10000)
export function publicHotel(row: HotelRow, _discountPercent: number) {
  const hotel = hotelDetails(row)
  const { totalRooms: _totalRooms, roomTypes, roomRates, breakfastPrice, dinnerPrice, extraBedPrice, ...publicDetails } = hotel
  return {
    ...publicDetails,
    roomTypes: roomTypes.map(hotelRoomTypeName),
    price: 0,
    pricesOnRequest: true,
    ...(roomRates?.length ? { defaultRoomType: roomRates.filter((room) => room.price > 0).reduce((lowest, room) => !lowest || room.price < lowest.price ? room : lowest, undefined as (typeof roomRates)[number] | undefined)?.roomType ?? roomRates[0].roomType } : {}),
    mealOptionsAvailable: breakfastPrice !== undefined && dinnerPrice !== undefined && !hotel.pricesOnRequest,
    extraBedAvailable: (extraBedPrice ?? 0) > 0 && !hotel.pricesOnRequest,
    ...(roomRates ? { roomRates: roomRates.map((room) => ({ roomType: room.roomType, price: 0 })) } : {}),
  }
}
export function adminHotel(row: HotelRow) {
  return { ...hotelDetails(row), contactName: row.contact_name, phone: row.phone, submittedPrice: row.submitted_price, status: row.status, version: row.version, ownerNote: row.owner_note, createdAt: row.created_at, updatedAt: row.updated_at }
}
export const hotelAccessCode = (row: Pick<HotelRow, 'phone' | 'details_json'>) =>
  partnerStatusAccessCode(hotelDetailsSchema.parse(JSON.parse(row.details_json)).name, row.phone)

export async function limitedBody(request: Request, limit: number) {
  if (Number(request.headers.get('Content-Length')) > limit) return null
  const reader = request.body?.getReader()
  if (!reader) return new Uint8Array()
  const chunks: Uint8Array[] = []
  let length = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    length += value.byteLength
    if (length > limit) { await reader.cancel(); return null }
    chunks.push(value)
  }
  const body = new Uint8Array(length)
  let offset = 0
  for (const chunk of chunks) { body.set(chunk, offset); offset += chunk.length }
  return body
}

export function validHotelJpeg(bytes: Uint8Array) {
  if (bytes.length < 20 || bytes.length > hotelPhotoLimit || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes.at(-2) !== 0xff || bytes.at(-1) !== 0xd9) return false
  let offset = 2
  while (offset + 4 < bytes.length) {
    if (bytes[offset] !== 0xff) return false
    const marker = bytes[offset + 1]
    const length = bytes[offset + 2] * 256 + bytes[offset + 3]
    if (length < 2 || offset + length + 2 > bytes.length) return false
    if ([0xc0, 0xc1, 0xc2].includes(marker)) {
      if (length < 8) return false
      const height = bytes[offset + 5] * 256 + bytes[offset + 6]
      const width = bytes[offset + 7] * 256 + bytes[offset + 8]
      return height > 0 && width > 0 && height <= hotelPhotoDimension && width <= hotelPhotoDimension
    }
    if (marker === 0xda) return false
    offset += length + 2
  }
  return false
}

export function registrationPhotoBytes(content: unknown) {
  if (content instanceof ArrayBuffer) return new Uint8Array(content)
  if (ArrayBuffer.isView(content)) return new Uint8Array(content.buffer, content.byteOffset, content.byteLength)
  if (Array.isArray(content) && content.every((byte) => Number.isInteger(byte) && byte >= 0 && byte <= 255)) return new Uint8Array(content)
  throw new TypeError('Registration photo content is not a valid byte sequence.')
}

export async function saveRegistrationPhoto(DB: D1Database, key: string, image: Uint8Array) {
  const content = new Uint8Array(image).buffer
  await DB.prepare('INSERT INTO registration_photos (photo_key, content) VALUES (?, ?)').bind(key, content).run()
}

export async function deleteRegistrationPhotos(DB: D1Database, keys: string[]) {
  if (!keys.length) return
  try {
    for (const key of keys) await DB.prepare('DELETE FROM registration_photos WHERE photo_key = ?').bind(key).run()
  } catch (error) {
    console.error('Registration photo cleanup failed', error)
    throw error
  }
}
