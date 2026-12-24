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

// Charges use full costs, so unpaid balances do not reduce profit.
// Cabs are driver and vehicle plus union cabs; extra charges are kept separate.
export function bookingSummary(bookings: MoneyBooking[]) {
  const totals = { sales: 0, hotelCost: 0, cabCost: 0, extraCharges: 0 }
  for (const booking of bookings) {
    totals.sales += booking.total
    totals.hotelCost += booking.stays.reduce((sum, stay) => sum + stay.total, 0)
    totals.cabCost += booking.driverVehicleTotal + booking.unionCabTotal
    totals.extraCharges += booking.extraCharges
  }
  const charges = totals.hotelCost + totals.cabCost + totals.extraCharges
  return { ...totals, charges, profit: totals.sales - charges }
}

export type PartnerBooking = MoneyBooking & Pick<OwnerBookingFields, 'vehicle'>
export interface PartnerTotal { name: string; total: number; paid: number }

// Vehicle totals are driver and vehicle only, so union cabs are excluded. Names match ignoring case.
export function partnerTotals(bookings: PartnerBooking[], today: string) {
  const hotels = new Map<string, PartnerTotal>()
  const vehicles = new Map<string, PartnerTotal>()
  const add = (map: Map<string, PartnerTotal>, name: string, total: number, paid: number) => {
    const key = name.trim().toLowerCase()
    const current = map.get(key) ?? { name: name.trim(), total: 0, paid: 0 }
    current.total += total
    current.paid += paid
    map.set(key, current)
  }
  for (const booking of bookings) {
    const amounts = settledAmounts(booking, today)
    booking.stays.forEach((stay, index) => add(hotels, stay.hotel, stay.total, amounts.hotelPaid[index]))
    add(vehicles, booking.vehicle, booking.driverVehicleTotal, amounts.driverVehiclePaid)
  }
  const sorted = (map: Map<string, PartnerTotal>) => [...map.values()].sort((a, b) => a.name.localeCompare(b.name))
  return { hotels: sorted(hotels), vehicles: sorted(vehicles) }
}
