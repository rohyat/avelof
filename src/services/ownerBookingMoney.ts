import { bookingStatus } from './ownerBookingNights.ts'
import type { OwnerBookingFields } from './ownerBookingSchema.ts'

export type MoneyBooking = Pick<OwnerBookingFields, 'startDate' | 'endDate' | 'total' | 'paid' | 'stays' | 'driverVehicleTotal' | 'driverVehiclePaid' | 'unionCabTotal' | 'extraCharges' | 'settleOnComplete'>

// Completed bookings count the remaining balance as paid unless the owner entered payments manually.
export function isSettled(booking: Pick<MoneyBooking, 'startDate' | 'endDate' | 'settleOnComplete'>, today: string) {
  return booking.settleOnComplete && bookingStatus(booking.startDate, booking.endDate, today) === 'completed'
}

export function settledAmounts(booking: MoneyBooking, today: string) {
  const settled = isSettled(booking, today)
  return {
    guestPaid: settled ? booking.total : booking.paid,
    hotelPaid: booking.stays.map(stay => settled ? stay.total : stay.paid),
    driverVehiclePaid: settled ? booking.driverVehicleTotal : booking.driverVehiclePaid,
  }
}

// Profit uses full costs, so unpaid balances do not reduce it.
export function bookingSummary(bookings: MoneyBooking[]) {
  const totals = { sales: 0, hotelCost: 0, driverVehicleCost: 0, extraCharges: 0 }
  for (const booking of bookings) {
    totals.sales += booking.total
    totals.hotelCost += booking.stays.reduce((sum, stay) => sum + stay.total, 0)
    totals.driverVehicleCost += booking.driverVehicleTotal
    totals.extraCharges += booking.extraCharges + booking.unionCabTotal
  }
  return { ...totals, profit: totals.sales - totals.hotelCost - totals.driverVehicleCost - totals.extraCharges }
}
