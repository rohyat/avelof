import { z } from 'zod'
import { ownerBookingRecordSchema } from './ownerBookingSchema'
import type { OwnerBooking, OwnerBookingFields } from './ownerBookingSchema'
import { localToday } from './ownerBookingNights'
import { HotelError, requestHotel } from './hotelService'

const partnerTotal = z.object({ name: z.string(), total: z.number(), paid: z.number() })
const listSchema = z.object({ bookings: z.array(ownerBookingRecordSchema), total: z.number().int().min(0), page: z.number().int().min(1), pageSize: z.literal(25), summary: z.object({ sales: z.number(), hotelCost: z.number(), cabCost: z.number(), extraCharges: z.number(), charges: z.number(), profit: z.number() }), partners: z.object({ hotels: z.array(partnerTotal), vehicles: z.array(partnerTotal) }) })
const responseSchema = z.object({ booking: ownerBookingRecordSchema })
const exportSchema = z.object({ bookings: z.array(ownerBookingRecordSchema) })

export async function listOwnerBookings(page: number, search: string, date: string, signal?: AbortSignal) {
  return listSchema.parse(await requestHotel('/api/owner-bookings', 'POST', { action: 'list', page, search, date, today: localToday() }, signal))
}
export async function exportOwnerBookings(search: string, date: string, id?: string, format: 'excel' | 'pdf' = 'excel') {
  const result = exportSchema.parse(await requestHotel('/api/owner-bookings', 'POST', { action: 'export', search, date, format, ...(id ? { id } : {}) }))
  if (!result.bookings.length) throw new HotelError('No bookings match the selected filters.', 404)
  return result.bookings
}
export async function saveOwnerBooking(id: string, fields: OwnerBookingFields, previous?: OwnerBooking) {
  const booking = responseSchema.parse(await requestHotel('/api/owner-bookings', previous ? 'PATCH' : 'POST', { id, ...fields, ...(previous ? { version: previous.version } : {}) })).booking
  if (booking.id !== id) throw new HotelError('Booking storage could not be confirmed. Retry with the same details.', 503)
  return booking
}
