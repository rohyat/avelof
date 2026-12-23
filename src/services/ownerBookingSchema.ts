import { z } from 'zod'
import { indianPhoneNumber } from './phoneNumbers.ts'

const date = z.iso.date()
const money = z.number().int().min(0).max(1000000000)
const stay = z.object({
  hotel: z.string().trim().min(1).max(120),
  place: z.string().trim().max(120).default(''),
  checkIn: date,
  checkOut: date,
  total: money,
  paid: money,
}).strict().refine(value => value.paid <= value.total, { message: 'Hotel advance cannot exceed its total.', path: ['paid'] })

export function bookingDates(start: string, end: string): string[] {
  const first = Date.parse(`${start}T00:00:00Z`)
  const last = Date.parse(`${end}T00:00:00Z`)
  const count = (last - first) / 86400000 + 1
  if (!Number.isInteger(count) || count < 1 || count > 31) return []
  return Array.from({ length: count }, (_, index) => new Date(first + index * 86400000).toISOString().slice(0, 10))
}

export const ownerBookingFieldsSchema = z.object({
  reference: z.string().trim().min(1).max(60),
  guestName: z.string().trim().min(1).max(100),
  phone: z.string().trim().max(30).transform(indianPhoneNumber).refine(Boolean, 'Enter a valid 10-digit Indian phone number.'),
  vehicle: z.string().trim().min(1).max(120),
  startDate: date,
  endDate: date,
  days: z.array(z.object({ date, route: z.string().trim().max(300) }).strict()).min(1).max(31),
  stays: z.array(stay).max(30),
  total: money,
  paid: money,
  driverTotal: money.default(0),
  driverPaid: money.default(0),
  vehicleTotal: money.default(0),
  vehiclePaid: money.default(0),
  extraCharges: money.default(0),
  settleOnComplete: z.boolean().default(true),
  unionIncluded: z.boolean(),
  unionDetails: z.string().trim().max(1000),
}).strict().superRefine((booking, context) => {
  const dates = bookingDates(booking.startDate, booking.endDate)
  if (!dates.length || dates.length !== booking.days.length || dates.some((value, index) => value !== booking.days[index]?.date)) {
    context.addIssue({ code: 'custom', message: 'Choose a trip of 1 to 31 days and provide a route entry for each date.' })
  }
  if (booking.paid > booking.total) context.addIssue({ code: 'custom', message: 'Guest payment cannot exceed the booking total.', path: ['paid'] })
  if (booking.driverPaid > booking.driverTotal) context.addIssue({ code: 'custom', message: 'Driver payment cannot exceed the driver amount.', path: ['driverPaid'] })
  if (booking.vehiclePaid > booking.vehicleTotal) context.addIssue({ code: 'custom', message: 'Vehicle payment cannot exceed the vehicle amount.', path: ['vehiclePaid'] })
  const ordered = [...booking.stays].sort((a, b) => a.checkIn.localeCompare(b.checkIn))
  ordered.forEach((item, index) => {
    if (item.checkIn < booking.startDate || item.checkOut > booking.endDate || item.checkIn >= item.checkOut) {
      context.addIssue({ code: 'custom', message: 'Hotel dates must be within the trip, with checkout after check-in.' })
    }
    if (index && ordered[index - 1].checkOut > item.checkIn) {
      context.addIssue({ code: 'custom', message: 'Hotel stays cannot overlap.' })
    }
  })
})

export const ownerBookingCreateSchema = ownerBookingFieldsSchema.safeExtend({ id: z.uuidv4().toLowerCase() })
export const ownerBookingUpdateSchema = ownerBookingCreateSchema.safeExtend({ version: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER) })
export const ownerBookingRecordSchema = ownerBookingUpdateSchema.safeExtend({ createdAt: z.string(), updatedAt: z.string() })
export type OwnerBookingFields = z.infer<typeof ownerBookingFieldsSchema>
export type OwnerBooking = z.infer<typeof ownerBookingRecordSchema>
