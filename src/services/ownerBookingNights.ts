import { bookingDates } from './ownerBookingSchema.ts'

export type BookingStatus = 'running' | 'confirmed' | 'completed'
export const bookingStatusLabels: Record<BookingStatus, string> = { running: 'Running', confirmed: 'Confirmed', completed: 'Completed' }

export type NightRow = { date: string; location: string; hotel: string; total: number; paid: number }
type Stay = { hotel: string; place: string; checkIn: string; checkOut: string; total: number; paid: number }

function addDay(date: string) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + 86400000).toISOString().slice(0, 10)
}

export function localToday() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

export function bookingStatus(startDate: string, endDate: string, today: string): BookingStatus {
  if (today < startDate) return 'confirmed'
  if (today <= endDate) return 'running'
  return 'completed'
}

export function nightDates(startDate: string, endDate: string): string[] {
  return bookingDates(startDate, endDate).slice(0, -1)
}

// Consecutive nights at the same hotel and place become one stay.
export function staysFromNights(rows: NightRow[]): Stay[] {
  const stays: Stay[] = []
  for (const row of rows) {
    if (!row.hotel) continue
    const hotel = row.hotel.trim()
    const place = row.location.trim()
    const last = stays.at(-1)
    if (last && last.hotel === hotel && last.place === place && last.checkOut === row.date) {
      last.checkOut = addDay(row.date)
      last.total += row.total
      last.paid += row.paid
    } else {
      stays.push({ hotel, place, checkIn: row.date, checkOut: addDay(row.date), total: row.total, paid: row.paid })
    }
  }
  return stays
}

// Amounts sit on the first night of a stay; later nights of the same stay carry zero.
export function nightRowsFromStays(dates: string[], stays: Stay[]): NightRow[] {
  return dates.map(date => {
    const stay = stays.find(item => item.checkIn <= date && date < item.checkOut)
    if (!stay) return { date, location: '', hotel: '', total: 0, paid: 0 }
    const first = stay.checkIn === date
    return { date, location: stay.place, hotel: stay.hotel, total: first ? stay.total : 0, paid: first ? stay.paid : 0 }
  })
}
