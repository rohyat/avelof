import { rentalCars } from '../data/catalog'
import { destinationOptions } from '../data/destinationOptions'
import { tripStayStyles, whatsappCabOptions, type TripStayStyle } from '../data/whatsappTrip'
import { createWhatsAppUrl } from './bookingService'

export interface WhatsAppTrip {
  startDate: string
  endDate: string
  dateChoice: string
  adults: number
  children: number
  youngChildren: number
  placeIds: string[]
  stay: TripStayStyle | ''
  vehicleId: string
  unionCabIds: string[]
  notes: string
}

export function formatWhatsAppTrip(trip: WhatsAppTrip) {
  const places = destinationOptions.filter((place) => trip.placeIds.includes(place.id))
  const stay = tripStayStyles.find((option) => option.id === trip.stay)
  const cabOptions = whatsappCabOptions(trip.placeIds)
  const cabs = cabOptions.filter((option) => trip.unionCabIds.includes(option.id))
  const vehicle = rentalCars.find((car) => car.id === trip.vehicleId)
  return [
    'Hello AVELOF! Please help me plan my Kashmir trip.',
    '',
    `Dates: ${trip.dateChoice === 'exact' ? `${trip.startDate} to ${trip.endDate}` : `Around ${formatTripMonth(trip.dateChoice)} (exact dates to be confirmed)`}`,
    `Travellers: ${trip.adults} adult(s) (15+), ${trip.children} child(ren) (6–14), ${trip.youngChildren} child(ren) under 6`,
    `Places: ${places.length ? places.map((place) => place.name).join(', ') : 'None selected'}`,
    '',
    `Stay preference for the trip: ${stay ? `${stay.name} (${stay.stars})` : 'Not selected'}`,
    '',
    `Vehicle: ${vehicle?.name ?? 'Help me choose'}`,
    ...(cabOptions.length ? [`Local cabs / chain vehicles: ${cabs.length ? cabs.map((cab) => cab.label).join('; ') : 'None requested'}`] : []),
    ...(trip.notes.trim() ? ['', `Anything else: ${trip.notes.trim()}`] : []),
    '',
    'Please contact me with options. I understand this is an enquiry, not a confirmed booking.',
  ].join('\n')
}

export function formatTripMonth(value: string) {
  const [year, month] = value.split('-').map(Number)
  return new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric' }).format(new Date(year, month - 1, 1))
}

export function whatsAppTripUrl(trip: WhatsAppTrip) {
  return createWhatsAppUrl(formatWhatsAppTrip(trip))
}
