import { bookingStatus } from './ownerBookingNights.ts'
import type { OwnerBookingFields } from './ownerBookingSchema.ts'

export type MoneyBooking = Pick<OwnerBookingFields, 'startDate' | 'endDate' | 'total' | 'paid' | 'stays' | 'driverTotal' | 'driverPaid' | 'vehicleTotal' | 'vehiclePaid' | 'extraCharges' | 'settleOnComplete'>

// Completed bookings count the remaining balance as paid unless the owner entered payments manually.
export function isSettled(booking: Pick<MoneyBooking, 'startDate' | 'endDate' | 'settleOnComplete'>, today: string) {
  return booking.settleOnComplete && bookingStatus(booking.startDate, booking.endDate, today) === 'completed'
}

export function settledAmounts(booking: MoneyBooking, today: string) {
  const settled = isSettled(booking, today)
  return {
    guestPaid: settled ? booking.total : booking.paid,
    hotelPaid: booking.stays.map(stay => settled ? stay.total : stay.paid),
    driverPaid: settled ? booking.driverTotal : booking.driverPaid,
    vehiclePaid: settled ? booking.vehicleTotal : booking.vehiclePaid,
  }
}

export function bookingSummary(bookings: MoneyBooking[], today: string) {
  const totals = { sales: 0, hotelPaid: 0, driverVehiclePaid: 0, extraCharges: 0 }
  for (const booking of bookings) {
    const amounts = settledAmounts(booking, today)
    totals.sales += booking.total
    totals.hotelPaid += amounts.hotelPaid.reduce((sum, paid) => sum + paid, 0)
    totals.driverVehiclePaid += amounts.driverPaid + amounts.vehiclePaid
    totals.extraCharges += booking.extraCharges
  }
  return { ...totals, profit: totals.sales - totals.hotelPaid - totals.driverVehiclePaid - totals.extraCharges }
}
