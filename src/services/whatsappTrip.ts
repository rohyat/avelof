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
}

export function formatWhatsAppTrip(trip: WhatsAppTrip) {
  const places = destinationOptions.filter((place) => trip.placeIds.includes(place.id))
  const stay = tripStayStyles.find((option) => option.id === trip.stay)
  const cabOptions = whatsappCabOptions(trip.placeIds)
  const cabs = cabOptions.filter((option) => trip.unionCabIds.includes(option.id))
  const vehicle = rentalCars.find((car) => car.id === trip.vehicleId)
  return [
    'Hello AVELOF!',
    '',
    'These are my requirements:',
    `Dates: ${trip.dateChoice === 'exact' ? `${trip.startDate} to ${trip.endDate}` : formatTripMonth(trip.dateChoice)}`,
    `Travellers: ${trip.adults} adult(s) (15+)${trip.children ? `, ${trip.children} child(ren) (6–14)` : ''}${trip.youngChildren ? `, ${trip.youngChildren} child(ren) under 6` : ''}`,
    ...(places.length ? [`Places: ${places.map((place) => place.name).join(', ')}`] : []),
    ...(stay ? [`Stay: ${stay.name}`] : []),
    ...(vehicle ? [`Vehicle: ${vehicle.name}`] : trip.vehicleId === 'help' ? ['Vehicle: Help me choose'] : []),
    ...(cabs.length ? [`Local cabs: ${cabs.map((cab) => cab.label).join('; ')}`] : []),
  ].join('\n')
}

export function formatTripMonth(value: string) {
  const [year, month] = value.split('-').map(Number)
  return new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric' }).format(new Date(year, month - 1, 1))
}

export function whatsAppTripUrl(trip: WhatsAppTrip) {
  return createWhatsAppUrl(formatWhatsAppTrip(trip))
}
