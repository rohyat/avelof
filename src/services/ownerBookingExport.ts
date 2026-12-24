import type { Row, SheetData } from 'write-excel-file/browser'
import type { OwnerBooking } from './ownerBookingSchema'
import { settledAmounts } from './ownerBookingMoney'
import { bookingStatus, bookingStatusLabels, localToday } from './ownerBookingNights'

const money = (paise: number) => paise / 100
const headers = (names: string[]): Row => names.map(value => ({ value, fontWeight: 'bold', backgroundColor: '#dcebe5' }))

export function bookingSpreadsheetData(bookings: OwnerBooking[]) {
  const summary: SheetData = [headers(['Booking ID', 'Guest name', 'Phone', 'Vehicle', 'Start date', 'End date', 'Days', 'Booking total (INR)', 'Guest paid (INR)', 'Guest balance (INR)', 'Driver and vehicle (INR)', 'Union cab price (INR)'])]
  const days: SheetData = [headers(['Booking ID', 'Day', 'Date', 'Route'])]
  const stays: SheetData = [headers(['Booking ID', 'Hotel', 'Hotel place', 'Check-in', 'Check-out', 'Hotel total (INR)', 'Hotel paid (INR)', 'Hotel balance (INR)'])]
  for (const booking of bookings) {
    summary.push([booking.reference, booking.guestName, booking.phone, booking.vehicle, booking.startDate, booking.endDate, booking.days.length, money(booking.total), money(booking.paid), money(booking.total - booking.paid), money(booking.driverVehicleTotal), money(booking.unionCabTotal)])
    booking.days.forEach((day, index) => days.push([booking.reference, index + 1, day.date, day.route]))
    booking.stays.forEach(stay => stays.push([booking.reference, stay.hotel, stay.place, stay.checkIn, stay.checkOut, money(stay.total), money(stay.paid), money(stay.total - stay.paid)]))
  }
  return [{ sheet: 'Bookings', data: summary }, { sheet: 'Daily itinerary', data: days }, { sheet: 'Hotel stays', data: stays }]
}

export async function downloadBookingsExcel(bookings: OwnerBooking[], filename: string) {
  const { default: writeExcelFile } = await import('write-excel-file/browser')
  await writeExcelFile(bookingSpreadsheetData(bookings)).toFile(`${filename}.xlsx`)
}

export async function buildBookingsPdf(bookings: OwnerBooking[]) {
  const [{ jsPDF }, response] = await Promise.all([import('jspdf'), fetch('/hind-Hind-Regular.ttf')])
  if (!response.ok) throw new Error('Could not load the font needed for the PDF. Please try again.')
  const bytes = new Uint8Array(await response.arrayBuffer())
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', compress: true })
  pdf.addFileToVFS('Hind-Regular.ttf', btoa(binary))
  pdf.addFont('Hind-Regular.ttf', 'hind', 'normal')
  pdf.setFont('hind', 'normal')
  pdf.setProperties({ title: 'AVELOF private bookings', subject: 'Owner booking records' })
  const left = 16
  const width = pdf.internal.pageSize.getWidth() - left * 2
  const bottom = pdf.internal.pageSize.getHeight() - 16
  let y = 18
  function line(text: string, size = 10) {
    pdf.setFontSize(size)
    const lines: string[] = pdf.splitTextToSize(text || '-', width)
    for (const item of lines) {
      if (y + 6 > bottom) { pdf.addPage(); y = 18 }
      pdf.text(item, left, y)
      y += size * 0.45
    }
    y += 1
  }
  const amount = (value: number) => `INR ${money(value).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  const today = localToday()
  line('AVELOF - PRIVATE BOOKING RECORDS', 16)
  line('Contains guest contact and payment information. Keep this file private.', 10)
  for (const booking of bookings) {
    const amounts = settledAmounts(booking, today)
    y += 4
    line(`Booking ID: ${booking.reference}`, 14)
    line(`Guest: ${booking.guestName} | Phone: ${booking.phone}`)
    line(`Vehicle: ${booking.vehicle}`)
    line(`Dates: ${booking.startDate} to ${booking.endDate} | ${booking.days.length} days | Status: ${bookingStatusLabels[bookingStatus(booking.startDate, booking.endDate, today)]}`)
    line(`Created: ${booking.createdAt} | Last updated: ${booking.updatedAt}`)
    line('Guest payment', 12)
    line(`Total: ${amount(booking.total)} | Paid: ${amount(amounts.guestPaid)} | Balance: ${amount(booking.total - amounts.guestPaid)}`)
    line('Driver, vehicle and other charges', 12)
    line(`Driver and vehicle: ${amount(booking.driverVehicleTotal)} | Paid: ${amount(amounts.driverVehiclePaid)} | Balance: ${amount(booking.driverVehicleTotal - amounts.driverVehiclePaid)}`)
    line(`Union cab price: ${amount(booking.unionCabTotal)} | Extra charges: ${amount(booking.extraCharges)}`)
    line(`Full payment settles on completion: ${booking.settleOnComplete ? 'Yes' : 'No'}`)
    line('Daily itinerary', 12)
    booking.days.forEach((day, index) => line(`Day ${index + 1} - ${day.date}: ${day.route || 'Route not entered'}`))
    line('Hotel stays', 12)
    if (!booking.stays.length) line('No hotel stays entered.')
    booking.stays.forEach((stay, index) => {
      const paid = amounts.hotelPaid[index]
      line(`${stay.hotel} | Place: ${stay.place || 'Not entered'} | ${stay.checkIn} to ${stay.checkOut}`)
      line(`Hotel total: ${amount(stay.total)} | Paid: ${amount(paid)} | Balance: ${amount(stay.total - paid)}`)
    })
  }
  return pdf
}

export async function downloadBookingsPdf(bookings: OwnerBooking[], filename: string) {
  const pdf = await buildBookingsPdf(bookings)
  pdf.save(`${filename}.pdf`)
}
