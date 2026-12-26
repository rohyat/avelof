import { z } from 'zod'
import { guestRecordSchema } from './guestSchema'
import type { GuestFields, GuestRecord } from './guestSchema'
import { HotelError, requestHotel } from './hotelService'

const listSchema = z.object({ guests: z.array(guestRecordSchema), total: z.number().int().min(0), page: z.number().int().min(1), pageSize: z.literal(25) })
const responseSchema = z.object({ guest: guestRecordSchema })

export async function listGuests(page: number, search: string, signal?: AbortSignal) {
  return listSchema.parse(await requestHotel('/api/guests', 'POST', { action: 'list', page, search }, signal))
}
export async function createGuest(id: string, fields: GuestFields) {
  const guest = responseSchema.parse(await requestHotel('/api/guests', 'POST', { action: 'create', id, ...fields })).guest
  if (guest.id !== id) throw new HotelError('Guest storage could not be confirmed. Retry with the same details.', 503)
  return guest
}
export async function markGuestCalled(id: string) {
  return responseSchema.parse(await requestHotel('/api/guests', 'POST', { action: 'call', id })).guest
}
export async function updateGuest(guest: GuestRecord, fields: GuestFields) {
  return responseSchema.parse(await requestHotel('/api/guests', 'PATCH', { id: guest.id, version: guest.version, ...fields })).guest
}
export async function deleteGuest(guest: GuestRecord) {
  z.object({ deleted: z.literal(true) }).parse(await requestHotel('/api/guests', 'DELETE', { id: guest.id, version: guest.version }))
}
export async function resetGuests() {
  z.object({ reset: z.literal(true) }).parse(await requestHotel('/api/guests', 'DELETE', { reset: true }))
}