import { activitiesForPlaces } from '../data/activities'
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
  placeIds: string[]
  stays: Record<string, TripStayStyle>
  activityIds: string[]
  helpWithActivities: boolean
  vehicleId: string
  unionCabIds: string[]
  notes: string
}

export function formatWhatsAppTrip(trip: WhatsAppTrip) {
  const places = destinationOptions.filter((place) => trip.placeIds.includes(place.id))
  const stays = places.map((place) => {
    const choice = trip.stays[place.id]
    const style = tripStayStyles.find((option) => option.id === choice)
    const label = style ? `${style.name} (${style.stars})` : 'Help me decide'
    return `- ${place.name}: ${label}`
  })
  const activities = activitiesForPlaces(trip.placeIds).filter((activity) => trip.activityIds.includes(activity.id))
  const cabOptions = whatsappCabOptions(trip.placeIds)
  const cabs = cabOptions.filter((option) => trip.unionCabIds.includes(option.id))
  const vehicle = rentalCars.find((car) => car.id === trip.vehicleId)
  return [
    'Hello AVELOF! Please help me plan my Kashmir trip.',
    '',
    `Dates: ${trip.dateChoice === 'exact' ? `${trip.startDate} to ${trip.endDate}` : `Around ${formatTripMonth(trip.dateChoice)} (exact dates to be confirmed)`}`,
    `Travellers: ${trip.adults} adult(s), ${trip.children} child(ren)`,
    `Places: ${places.map((place) => place.name).join(', ')}`,
    '',
    'Stay preferences:',
    ...stays,
    '',
    `Vehicle: ${vehicle?.name ?? 'Help me choose'}`,
    ...(cabOptions.length ? [`Local cabs / chain vehicles: ${cabs.length ? cabs.map((cab) => cab.label).join('; ') : 'None requested'}`] : []),
    `Activities: ${trip.helpWithActivities ? 'Help me decide later' : activities.length ? activities.map((activity) => `${activity.destination}: ${activity.name}`).join('; ') : 'None selected'}`,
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

export function whatsAppTripHelpUrl() {
  return createWhatsAppUrl('Hello AVELOF! Please help me plan my Kashmir trip.')
}
