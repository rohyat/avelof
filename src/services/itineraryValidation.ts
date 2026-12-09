import type { z } from 'zod'

export type ItineraryProblem = { message: string; section: string }

const fieldNames: Record<string, string> = {
  guestName: 'Guest name', title: 'Package title', travellers: 'Number of guests',
  numAdults: 'Number of adults', numChildren: 'Number of children',
  pricePerAdult: 'Price per adult', pricePerChild: 'Price per child',
  roomsPerNight: 'Rooms per night', roomTypes: 'Room types', roomExtraBeds: 'Room extra beds',
  pricePerPerson: 'Price per person', travelDate: 'Arrival date', advancePercent: 'Advance payment',
  transport: 'Transport', tier: 'Package tier', arrivalLocation: 'Arrival location',
  dayType: 'day type', destination: 'destination', overnight: 'overnight stay',
  overnightType: 'stay type', detail: 'description', bullets: 'sightseeing', image: 'photo',
  packageItems: 'Package checklist', tips: 'Travel tips', hotelChoices: 'Hotel choices',
  hotelPhotos: 'Hotel photos', hotelNames: 'Hotel names', hotelTiers: 'Hotel categories',
}

export function itineraryProblems(
  issues: readonly z.core.$ZodIssue[],
  inputs: { dayCount: string; dayCountValue: number; travellers: string; advancePercent: string },
): ItineraryProblem[] {
  const problems: ItineraryProblem[] = []
  if (!inputs.dayCount.trim() || Number(inputs.dayCount) !== inputs.dayCountValue) {
    problems.push({ message: 'Number of days: enter a whole number between 2 and 15.', section: 'itinerary-overview' })
  }
  if (!inputs.travellers.trim()) problems.push({ message: 'Number of guests: enter a value from 1 to 100.', section: 'itinerary-overview' })
  if (!inputs.advancePercent.trim()) problems.push({ message: 'Advance payment: enter a percentage from 0 to 100.', section: 'itinerary-overview' })

  const seenPaths = new Set<string>()
  for (const issue of issues) {
    const path = JSON.stringify(issue.path)
    if (seenPaths.has(path)) continue
    seenPaths.add(path)
    const [key, index, field] = issue.path
    const name = typeof key === 'string' ? fieldNames[key] ?? key : 'Itinerary'
    const day = key === 'days' && typeof index === 'number'
    const dayField = field === 'title' ? 'title' : typeof field === 'string' ? fieldNames[field] ?? field : 'details'
    const label = day ? `Day ${index + 1} ${dayField}` : name
    const section = key === 'guestName' ? 'itinerary-guest' : day ? 'itinerary-days' : key === 'packageItems' ? 'itinerary-checklist' : key === 'tips' ? 'itinerary-tips' : typeof key === 'string' && key.startsWith('hotel') ? 'itinerary-hotels' : 'itinerary-overview'
    const message = `${label}: ${issue.message}`
    if (!problems.some(problem => problem.message === message)) problems.push({ message, section })
  }
  return problems
}
