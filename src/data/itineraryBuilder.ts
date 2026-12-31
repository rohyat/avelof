import { rentalCars } from './catalog.ts'
import { destinationOptions, isSrinagarExcursion } from './destinationOptions.ts'
import { kashmirPhotoGallery } from './kashmirPhotoGallery.ts'
import { hotelsForPackageStay } from '../services/packageHotels.ts'
import type { BuilderDay, ItineraryDraft } from '../services/itineraryBuilderSchema.ts'
import type { Hotel } from '../types.ts'

export const itineraryTips = [
  { title: 'Mobile network', detail: 'Outside-J&K prepaid SIMs generally do not work. Postpaid generally works; coverage varies.' },
  { title: 'Carry some cash', detail: 'Keep some cash handy for local purchases and places with limited connectivity.' },
  { title: 'Winter essentials', detail: 'Pack sweaters, warm jackets, gloves and sturdy shoes with good grip.' },
  { title: 'Documents', detail: 'Carry a valid government-issued photo ID for each guest and your travel confirmations.' },
]
export const gondolaPhasePrices = { phase1: 800, phase2: 1800 }
export const itineraryPackageItems = [
  { id: 'accommodation', label: 'Hotel stays', included: true, quantity: 1 },
  { id: 'breakfast', label: 'Breakfast', included: true, quantity: 1 },
  { id: 'dinner', label: 'Dinner', included: true, quantity: 1 },
  { id: 'private-cab', label: 'Private vehicle throughout the trip', included: true, quantity: 1 },
  { id: 'pickup-drop', label: 'Arrival pickup and departure drop', included: true, quantity: 1 },
  { id: 'sightseeing', label: 'Transfers and sightseeing as per itinerary', included: true, quantity: 1 },
  { id: 'tolls', label: 'Toll taxes', included: true, quantity: 1 },
  { id: 'shikara', label: 'Complementary one-hour Shikara ride', included: true, quantity: 1, durationMinutes: 60 as const },
  { id: 'pahalgam-union', label: 'Pahalgam union cabs for Aru Valley, Betaab Valley and Chandanwari', included: false, pricePerUnit: 2600, quantity: 1 },
  { id: 'chain-vehicle', label: 'Chain vehicles from Tangmarg to Gulmarg during snowfall', included: false, pricePerUnit: 2600, quantity: 1 },
  { id: 'sonamarg-chain', label: 'Chain vehicles in Sonamarg during snowfall', included: false, pricePerUnit: 2600, quantity: 1 },
  { id: 'zojila-union', label: 'Sonamarg union cabs for Zojila Pass', included: false, pricePerUnit: 4000, quantity: 1 },
  { id: 'gondola', label: 'Gulmarg Gondola tickets (subject to availability)', included: false, pricePerUnit: gondolaPhasePrices.phase1, quantity: 1, childOptions: [
    { id: 'gondola-phase1', label: 'Phase 1', price: gondolaPhasePrices.phase1, selected: false },
    { id: 'gondola-phase2', label: 'Phase 2 (includes Phase 1)', price: gondolaPhasePrices.phase2, selected: false },
  ] },
  { id: 'optional-activities', label: 'Optional activities in Sonamarg, Gulmarg and Pahalgam', included: false, quantity: 1 },
  { id: 'winter-clothing', label: 'Winter boots, jackets and sweaters', included: false, quantity: 1 },
  { id: 'lunch', label: 'Lunch', included: false, quantity: 1 },
  { id: 'flights', label: 'Flights and travel insurance', included: false, quantity: 1 },
]
export function shikaraDurationLabel(durationMinutes: number | undefined) {
  return durationMinutes === 90
    ? '90-minute Shikara ride'
    : 'Complementary one-hour Shikara ride'
}
export function itineraryMealChoice(draft: ItineraryDraft) {
  const included = (id: string) => draft.packageItems.some(item => item.id === id && item.included)
  return included('breakfast') ? included('dinner') ? 'both' : 'breakfast' : included('dinner') ? 'dinner' : 'none'
}
export function changeItineraryMeals(draft: ItineraryDraft, choice: string): ItineraryDraft {
  const items = [...draft.packageItems]
  for (const id of ['breakfast', 'dinner']) {
    const included = choice === 'both' || choice === id
    const index = items.findIndex(item => item.id === id)
    if (index >= 0) items[index] = { ...items[index], included }
    else if (included) items.splice(id === 'breakfast' ? 1 : 2, 0, { ...itineraryPackageItems.find(item => item.id === id)!, included })
  }
  return { ...draft, packageItems: items }
}
export function itineraryPackageDetails(draft: ItineraryDraft) {
  const selected = (id: string) => draft.packageItems.some(item => item.id === id && item.included)
  const meals = [['breakfast', 'Breakfast'], ['lunch', 'Lunch'], ['dinner', 'Dinner']].filter(([id]) => selected(id)).map(([, label]) => label)
  return {
    inclusions: draft.packageItems.filter(item => item.included).map(item => item.label),
    exclusions: draft.packageItems.filter(item => !item.included).map(item => item.label),
    mealPlan: meals.length === 3 ? 'Breakfast, lunch & dinner' : meals.length === 2 ? `${meals[0]} & ${meals[1].toLowerCase()}` : meals.length === 1 ? `${meals[0]} only` : 'No meals included',
  }
}
export function synchronizeActivityGuests(draft: ItineraryDraft): ItineraryDraft {
  const quantity = getGuestDistribution(draft).total
  return {
    ...draft,
    packageItems: draft.packageItems.map(item => {
      const defaults = itineraryPackageItems.find(value => value.id === item.id)
      return {
        ...item,
        ...(['pahalgam-union', 'zojila-union', 'chain-vehicle', 'sonamarg-chain'].includes(item.id) && defaults?.pricePerUnit !== undefined
          ? { pricePerUnit: item.customPricePerUnit ?? defaults.pricePerUnit }
          : item.id === 'gondola' && defaults?.pricePerUnit !== undefined ? { pricePerUnit: defaults.pricePerUnit }
          : defaults?.pricePerUnit !== undefined && item.pricePerUnit === undefined ? { pricePerUnit: defaults.pricePerUnit } : {}),
        ...(item.id === 'chain-vehicle' && ['Chain vehicles from Tangmarg to Gulmarg', 'Chain vehicle in Gulmarg during bad weather', 'Changed vehicles in Gulmarg during bad weather'].includes(item.label) ? { label: defaults!.label } : {}),
        ...(item.id === 'sonamarg-chain' && item.label === 'Chain vehicles in Sonamarg' ? { label: defaults!.label } : {}),
        ...(item.id === 'gondola' && item.label === 'Gulmarg Gondola tickets' ? { label: defaults!.label } : {}),
        ...(item.id === 'gondola' ? {
          quantity,
          childOptions: (item.childOptions ?? itineraryPackageItems.find(value => value.id === 'gondola')!.childOptions)?.map(option => ({
            ...option,
            ...(option.id === 'gondola-phase1' ? { price: gondolaPhasePrices.phase1 } : {}),
            ...(option.id === 'gondola-phase2' ? { price: gondolaPhasePrices.phase2 } : {}),
          })),
        } : {}),
      }
    }),
  }
}
export function calculateActivityPrice(item: ItineraryDraft['packageItems'][number]): number {
  if (!item.included || !item.pricePerUnit) return 0
  
  // If item has gondola phases, calculate based on selected phases and quantity
  if (item.id === 'gondola' && item.childOptions) {
    const selectedPhase2 = item.childOptions.find(opt => opt.id === 'gondola-phase2')?.selected
    const selectedPhase1 = item.childOptions.find(opt => opt.id === 'gondola-phase1')?.selected
    if (!selectedPhase1 && !selectedPhase2) return 0
    
    const phasePrice = selectedPhase2 ? gondolaPhasePrices.phase2 : gondolaPhasePrices.phase1
    const quantity = item.quantity ?? 1
    return phasePrice * quantity // Multiply by quantity for multiple tickets
  }
  
  // For union cabs and other items with quantity multiplier
  return item.pricePerUnit * (item.quantity ?? 1)
}
export function totalActivityPrice(draft: ItineraryDraft): number {
  return synchronizeActivityGuests(draft).packageItems
    .filter(item => item.id !== 'gondola')
    .reduce((sum, item) => sum + calculateActivityPrice(item), 0)
}
export function formatActivityDisplay(item: ItineraryDraft['packageItems'][number]): { label: string; quantity?: number } {
  // For gondola, show phase selection instead of quantity
  if (item.id === 'gondola' && item.childOptions && item.included) {
    const selectedPhase2 = item.childOptions.find(opt => opt.id === 'gondola-phase2')?.selected
    const selectedPhase1 = item.childOptions.find(opt => opt.id === 'gondola-phase1')?.selected
    if (selectedPhase2) return { label: 'Phase 1 & 2' }
    if (selectedPhase1) return { label: 'Phase 1 only' }
    return { label: item.label }
  }
  
  // For union cabs, show quantity
  if ((item.id === 'pahalgam-union' || item.id === 'zojila-union') && item.quantity && item.quantity > 1) {
    return { label: item.label, quantity: item.quantity }
  }
  
  return { label: item.label }
}

/**
 * Calculate guest distribution: if numAdults/numChildren not set, all are adults
 */
export function getGuestDistribution(draft: ItineraryDraft) {
  const numChildren = draft.numChildren ?? 0
  const numAdults = draft.numAdults ?? Math.max(0, draft.travellers - numChildren)
  
  return {
    numAdults,
    numChildren,
    total: numAdults + numChildren,
  }
}

/**
 * Calculate per-person base pricing (without activities)
 */
export function getBasePerPersonPrice(draft: ItineraryDraft) {
  const distribution = getGuestDistribution(draft)
  
  if (distribution.numChildren === 0 || !draft.pricePerAdult) {
    // No children, use original pricePerPerson
    return draft.pricePerPerson
  }
  
  const adultPrice = draft.pricePerAdult ?? draft.pricePerPerson
  const childPrice = draft.pricePerChild ?? (draft.pricePerAdult ? draft.pricePerAdult * 0.5 : draft.pricePerPerson)
  
  return {
    adultPrice,
    childPrice,
    weightedAverage: (adultPrice * distribution.numAdults + childPrice * distribution.numChildren) / distribution.total,
  }
}

/**
 * Distribute activity cost between adults (75%) and children (25%)
 */
export function distributeActivityCost(totalActivityCost: number, draft: ItineraryDraft) {
  const distribution = getGuestDistribution(draft)
  
  if (distribution.numAdults === 0) {
    return {
      adultActivityShare: 0,
      childActivityShare: totalActivityCost,
      adultCostPerPerson: 0,
      childCostPerPerson: distribution.numChildren > 0 ? totalActivityCost / distribution.numChildren : 0,
    }
  }

  if (distribution.numChildren === 0) {
    return {
      adultActivityShare: totalActivityCost,
      childActivityShare: 0,
      adultCostPerPerson: distribution.numAdults > 0 ? totalActivityCost / distribution.numAdults : 0,
      childCostPerPerson: 0,
    }
  }

  const adultActivityShare = totalActivityCost * 0.75
  const childActivityShare = totalActivityCost * 0.25
  
  return {
    adultActivityShare,
    childActivityShare,
    adultCostPerPerson: distribution.numAdults > 0 ? adultActivityShare / distribution.numAdults : 0,
    childCostPerPerson: distribution.numChildren > 0 ? childActivityShare / distribution.numChildren : 0,
  }
}

export function getPackagePricing(draft: ItineraryDraft) {
  const distribution = getGuestDistribution(draft)
  const activityTotal = totalActivityPrice(draft)
  const shares = distributeActivityCost(activityTotal, draft)
  const adult = draft.pricePerAdult ?? draft.pricePerPerson
  const child = draft.pricePerChild ?? (draft.pricePerAdult != null ? draft.pricePerAdult * 0.5 : draft.pricePerPerson)
  const baseTotal = adult * distribution.numAdults + child * distribution.numChildren
  return {
    distribution, activityTotal, baseTotal,
    totalWithActivities: baseTotal + activityTotal,
    adult, child,
    adultWithActivities: adult + shares.adultCostPerPerson,
    childWithActivities: child + shares.childCostPerPerson,
  }
}

export function getActivityLabels(draft: ItineraryDraft): string[] {
  return synchronizeActivityGuests(draft).packageItems
    .filter(item => item.included && item.pricePerUnit)
    .map(item => {
      if (item.id === 'gondola' && item.childOptions) {
        const selectedPhase2 = item.childOptions.find(opt => opt.id === 'gondola-phase2')?.selected
        const selectedPhase1 = item.childOptions.find(opt => opt.id === 'gondola-phase1')?.selected
        if (!selectedPhase1 && !selectedPhase2) return null
        const phase = selectedPhase2 ? 'Phase 1 & 2' : 'Phase 1'
        const quantity = item.quantity ?? 1
        return `${item.label} (${phase}, Qty ${quantity})`
      }

      const quantity = item.quantity ?? 1
      return quantity > 1 ? `${item.label} (Qty ${quantity})` : item.label
    })
    .filter(activity => activity !== null)
}

export function getActivitiesSummary(draft: ItineraryDraft): string {
  const activities = getActivityLabels(draft)

  if (activities.length === 0) return 'None'
  if (activities.length === 1) return activities[0]
  
  return activities.join(', ')
}

export function destinationByName(name: string) {
  return itineraryBuilderDestinations.find(place => [place.id, place.name, ...place.aliases].some(value => value.toLowerCase() === name.toLowerCase()))
}
const daksumDestination = {
  id: 'daksum', name: 'Daksum', aliases: ['Daksum Valley'],
  detail: 'Travel from Srinagar through south Kashmir toward Daksum. Kokernag Spring and Achabal Mughal Garden can be added as stops when time and access allow, followed by Daksum valley and Bringhi River scenery. Confirm stop order, road conditions and travel time locally.',
  image: kashmirPhotoGallery.valleyRiver.image,
  additionalPhotos: [],
  attractions: [
    { name: 'Kokernag Spring and Garden', detail: 'A possible southern Kashmir stop for the spring, stream and gardens, subject to route timing and access.' },
    { name: 'Achabal Mughal Garden', detail: 'A possible route stop to explore the historic garden and its water channels.' },
    { name: 'Daksum valley and Bringhi River scenery', detail: 'Enjoy the forested valley and river scenery from accessible, established areas.' },
    { name: 'Daksum forest walks', detail: 'Check local trail conditions and follow established routes.' },
  ],
}
export const itineraryBuilderDestinations = [...destinationOptions, daksumDestination]

export function suggestedOvernightForDestination(destination: string, startLocation: string) {
  const place = destinationByName(destination)
  return place && isSrinagarExcursion(place.id) ? startLocation : destination
}
export function destinationDay(destination: string, _index: number, departure = false): BuilderDay {
  const place = destination === 'Jammu' ? {
    name: 'Jammu', detail: 'Meet your driver in Jammu and continue along your agreed route. Plan travel time and stops with AVELOF.',
    attractions: [{ name: 'Jammu pickup' }, { name: 'Meet your driver' }, { name: 'Onward road transfer' }],
    image: kashmirPhotoGallery.valleyRiver.image,
  } : destination === 'Katra' ? {
    name: 'Katra', detail: 'Katra is the base for the Mata Vaishno Devi pilgrimage. Plan sufficient time for the journey and darshan, subject to official arrangements and access.',
    attractions: [{ name: 'Mata Vaishno Devi darshan' }, { name: 'Katra town' }, { name: 'Pilgrimage preparations' }],
    image: kashmirPhotoGallery.valleyRiver.image,
  } : destination === 'Patnitop' ? {
    name: 'Patnitop', detail: 'Enjoy the mountain scenery and pine forests around Patnitop. Visit local viewpoints as time, weather and road access allow.',
    attractions: [{ name: 'Patnitop viewpoints' }, { name: 'Pine forests' }, { name: 'Nathatop (subject to access)' }],
    image: kashmirPhotoGallery.valleyRiver.image,
  } : destination === 'Shiv Khori' ? {
    name: 'Shiv Khori', detail: 'Visit the Shiv Khori cave shrine near Ransoo. Allow time for the approach and darshan, subject to official arrangements and access.',
    attractions: [{ name: 'Shiv Khori cave shrine' }, { name: 'Ransoo approach' }, { name: 'Darshan (subject to access)' }],
    image: kashmirPhotoGallery.valleyRiver.image,
  } : destinationByName(destination)
  if (!place) throw new Error(`Unknown itinerary destination: ${destination}`)
  return {
    id: crypto.randomUUID(), dayType: 'Travel', destination: place.name, overnight: departure ? '' : place.name, overnightType: 'Hotel',
    title: departure ? 'Departure' : `Explore ${place.name}`,
    detail: departure ? `Transfer to ${place.name} for your onward journey. Confirm the pickup time with AVELOF.` : place.name === 'Pahalgam'
      ? 'Discover Pahalgam beside the Lidder River, with sightseeing at Aru Valley, Betaab Valley and Chandanwari, subject to time and road access. Local union cabs and entry fees follow your package inclusions.'
      : place.detail,
    bullets: departure ? ['Hotel checkout', 'Meet your driver', 'Onward transfer'] : place.attractions.slice(0, 5).map(attraction => attraction.name),
    image: place.image,
  }
}
export function arrivalDay(arrivalLocation: ItineraryDraft['arrivalLocation'], destination?: string): BuilderDay {
  const day = destinationDay(destination ?? arrivalLocation, 0)
  if (!destination) return {
    ...day, dayType: 'Leisure', title: `Arrive in ${arrivalLocation}`,
    detail: arrivalLocation === 'Katra' ? 'Arrive in Katra and check in. Enjoy time at your own pace; a Mata Vaishno Devi pilgrimage can be planned separately, subject to time and access.' : `Meet your driver in ${arrivalLocation}, transfer to your selected stay and explore key local places if time and access allow.`,
    bullets: arrivalLocation === 'Katra'
      ? ['Mata Vaishno Devi pilgrimage (optional)', 'Katra town', 'Pilgrimage preparations']
      : (destinationByName(arrivalLocation)?.attractions.slice(0, 5).map(attraction => attraction.name) ?? ['Arrival pickup', 'Meet your driver', 'Transfer and check-in']),
  }
  return {
    ...day, title: arrivalLocation === destination ? `Arrival and ${destination} sightseeing` : `${arrivalLocation} to ${destination}`,
    detail: `Arrive in ${arrivalLocation}, meet your driver and continue to ${destination}. ${day.detail}`,
  }
}
export function changeArrivalPlan(draft: ItineraryDraft, arrivalLocation: ItineraryDraft['arrivalLocation'], destination?: string): ItineraryDraft {
  const day = arrivalDay(arrivalLocation, destination)
  return synchronizeItinerary({ ...draft, arrivalLocation, arrivalSightseeing: Boolean(destination), days: [{ ...day, id: draft.days[0].id }, ...draft.days.slice(1)] }, draft)
}
export function dayStart(draft: ItineraryDraft, index: number) {
  return index === 0 ? draft.arrivalLocation : draft.days[index - 1].overnight
}
export function overnightOptions(draft: ItineraryDraft, index: number) {
  const day = draft.days[index]
  if (index === draft.days.length - 1) return []
  if (day.dayType === 'Leisure') return [dayStart(draft, index)]
  if (day.destination === 'Shiv Khori') return [dayStart(draft, index)]
  return [...new Set([day.destination, 'Srinagar', dayStart(draft, index)])]
}
export function synchronizeItinerary(next: ItineraryDraft, previous: ItineraryDraft): ItineraryDraft {
  const days = next.days.map(day => ({ ...day }))
  const result = { ...next, days }
  for (let index = 0; index < days.length; index++) {
    const day = days[index], start = dayStart(result, index)
    const final = index === days.length - 1
    if (final) { day.dayType = 'Travel'; day.overnight = ''; day.overnightType = 'Hotel' }
    else if (day.dayType === 'Leisure') { day.destination = start; day.overnight = start }
    else if (!overnightOptions(result, index).includes(day.overnight)) day.overnight = day.destination === 'Shiv Khori' ? start : day.destination
    if (day.overnight !== 'Srinagar') day.overnightType = 'Hotel'
    const oldIndex = previous.days.findIndex(value => value.id === day.id)
    const old = previous.days[oldIndex]
    if (old && old.dayType === day.dayType && old.destination === day.destination && old.overnight === day.overnight
      && dayStart(previous, oldIndex) === start && (index !== 0 || previous.arrivalSightseeing === result.arrivalSightseeing)) continue
    const content = destinationDay(day.destination, index, final)
    day.image = content.image; day.bullets = content.bullets
    if (final) {
      day.title = start === day.destination ? `Departure from ${day.destination}` : `${start} to ${day.destination} - Departure`
      day.detail = `Check out from your stay in ${start} and transfer to ${day.destination} for your onward journey. Confirm pickup time with AVELOF.`
    } else if (day.dayType === 'Leisure') {
      day.title = index === 0 ? `Arrive in ${start}` : `Explore ${start}`
      day.detail = start === 'Katra'
        ? `${index === 0 ? 'Arrive in Katra and check in. ' : ''}Enjoy time in Katra at your own pace; a Mata Vaishno Devi pilgrimage can be planned separately, subject to time and access.`
        : `${index === 0 ? `Arrive in ${start} and check in. ` : ''}Explore ${start} at your own pace, subject to time and access. Activities and transfers may require separate arrangements.`
      const place = destinationByName(start)
      day.bullets = start === 'Katra'
        ? ['Mata Vaishno Devi pilgrimage (optional)', 'Katra town', 'Pilgrimage preparations']
        : start === 'Jammu'
          ? ['Raghunath Temple', 'Bahu Fort', 'Bagh-e-Bahu']
        : place
          ? place.attractions.filter(attraction => start !== 'Sonamarg' || !['Zoji La', 'Alpine trekking country'].includes(attraction.name)).slice(0, 5).map(attraction => attraction.name === 'Tulip Garden' ? 'Tulip Garden (seasonal)' : attraction.name)
          : content.bullets
    } else {
      const returns = day.overnight !== day.destination
      day.title = `${start === day.destination ? `Explore ${day.destination}` : `${start} to ${day.destination}`}${returns ? ` - Return to ${day.overnight}` : ''}`
      day.detail = `${index === 0 ? `Arrive in ${start}, meet your driver and ` : ''}${start === day.destination ? 'Explore' : 'Travel to'} ${day.destination}. ${content.detail}${returns ? ` After the visit, return to ${day.overnight} for the night.` : ` Stay overnight in ${day.overnight}.`}`
    }
  }
  return result
}
export function updateDayPlan(draft: ItineraryDraft, index: number, patch: Partial<BuilderDay>): ItineraryDraft {
  const days = draft.days.map((day, i) => i === index ? { ...day, ...patch } : day)
  return synchronizeItinerary({ ...draft, days, ...(index === 0 ? { arrivalSightseeing: days[0].dayType === 'Travel' } : {}) }, draft)
}
/** Standard 6 days / 5 nights plan: Srinagar arrival, Sonamarg day trip, Gulmarg, Pahalgam, Srinagar, departure. */
function sixDayKashmirDays(): BuilderDay[] {
  return [
    arrivalDay('Srinagar'),
    { ...destinationDay('Sonamarg', 1), overnight: 'Srinagar' },
    destinationDay('Gulmarg', 2),
    destinationDay('Pahalgam', 3),
    destinationDay('Srinagar', 4),
    destinationDay('Srinagar', 5, true),
  ]
}
export function createItineraryDraft(tier: ItineraryDraft['tier'] = 'premium'): ItineraryDraft {
  const base: ItineraryDraft = {
    guestName: '', title: 'Complete Kashmir package', tier, travellers: 2, roomsPerNight: null, roomTypes: [], roomExtraBeds: [], pricePerPerson: 0, travelDate: '', travelEndDate: '', ticketsBooked: 'not-sure',
    arrivalLocation: 'Srinagar', arrivalSightseeing: false,
    advancePercent: 20, priceNote: 'Prices are negotiable. Not a final quote. Open to negotiation.',
    transport: rentalCars[0].name, days: sixDayKashmirDays(),
    hotelChoices: {}, hotelPhotos: {}, hotelNames: {}, packageItems: itineraryPackageItems.map(item => ({ ...item })),
    tips: itineraryTips.map(tip => ({ ...tip })),
  }
  return synchronizeItinerary(base, { ...base, days: [] })
}
export function resizeItinerary(draft: ItineraryDraft, count: number): ItineraryDraft {
  if (!Number.isInteger(count) || count < 2 || count > 15) throw new RangeError('Choose between 2 and 15 days.')
  const departure = draft.days.at(-1)!
  const touring = draft.days.slice(0, -1)
  const next = Array.from({ length: count - 1 }, (_, index) => touring[index] ?? destinationDay(touring.at(-1)?.destination ?? 'Srinagar', index))
  const days = [...next, departure]
  return synchronizeItinerary({ ...draft, days }, draft)
}
export const stayChoiceKey = (location: string, propertyType = 'Hotel') => propertyType === 'Hotel' ? location : `${location} (${propertyType})`
export const itineraryTierNames: Record<ItineraryDraft['tier'], string> = { deluxe: 'Comfort', classic: 'Classic', premium: 'Premium', luxury: 'Luxury' }
export function stayHotelTier(draft: ItineraryDraft, location: string, propertyType = 'Hotel') {
  return draft.hotelTiers?.[stayChoiceKey(location, propertyType)] ?? draft.tier
}
export function changeStayHotelTier(draft: ItineraryDraft, key: string, tier?: ItineraryDraft['tier']): ItineraryDraft {
  const hotelTiers = { ...draft.hotelTiers }
  if (tier) hotelTiers[key] = tier
  else delete hotelTiers[key]
  return { ...draft, hotelTiers }
}
export function itineraryStays(draft: ItineraryDraft) {
  const counts = new Map<string, { key: string; location: string; propertyType: 'Hotel' | 'Houseboat'; nights: number; hotel: string }>()
  for (const day of draft.days) if (day.overnight) {
    const key = stayChoiceKey(day.overnight, day.overnightType)
    const existing = counts.get(key)
    if (existing) existing.nights++
    else counts.set(key, { key, location: day.overnight, propertyType: day.overnightType, nights: 1, hotel: '' })
  }
  return [...counts.values()]
}
export function eligibleStayHotels(draft: ItineraryDraft, hotels: Hotel[], location: string, propertyType: 'Hotel' | 'Houseboat' = 'Hotel') {
  if (propertyType === 'Houseboat' && location !== 'Srinagar') return []
  return hotelsForPackageStay(hotels, stayHotelTier(draft, location, propertyType), { location, nights: 1, hotel: '', propertyType }, hotels.length)
}
export function groupedStayHotels(draft: ItineraryDraft, hotels: Hotel[], location: string, propertyType: 'Hotel' | 'Houseboat' = 'Hotel') {
  const tiers = ['deluxe', 'classic', 'premium', 'luxury'] as const
  const packageIndex = tiers.indexOf(draft.tier)
  const candidates = (tier: ItineraryDraft['tier']) => eligibleStayHotels({ ...draft, hotelTiers: { ...draft.hotelTiers, [stayChoiceKey(location, propertyType)]: tier } }, hotels, location, propertyType)
  const seen = new Set<string>()
  const unique = (values: Hotel[]) => values.filter(hotel => { if (seen.has(hotel.id)) return false; seen.add(hotel.id); return true })
  const matching = unique(candidates(draft.tier))
  const above = unique(tiers.slice(packageIndex + 1).flatMap(candidates))
  const below = unique(tiers.slice(0, packageIndex).flatMap(candidates))
  return { matching, above, below }
}
export function itineraryPdfFilename(guestName: string) {
  return `AVELOF-${guestName.trim().replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '') || 'Guest'}-Itinerary.pdf`
}
export function selectedStayHotels(draft: ItineraryDraft, hotels: Hotel[], location: string, propertyType: 'Hotel' | 'Houseboat' = 'Hotel') {
  if (propertyType === 'Houseboat' && location !== 'Srinagar') return []
  const naming = draft.hotelNames[stayChoiceKey(location, propertyType)]
  if (naming && !naming.useCategory && naming.name.trim()) return []
  const choices = draft.hotelChoices[stayChoiceKey(location, propertyType)]
  if (choices === undefined) return naming && !naming.useCategory ? eligibleStayHotels(draft, hotels, location, propertyType).slice(0, 3) : []
  const candidates = (['deluxe', 'classic', 'premium', 'luxury'] as const).flatMap(tier => hotelsForPackageStay(hotels, tier, { location, nights: 1, hotel: '', propertyType }, hotels.length))
  const unique = new Map(candidates.map(hotel => [hotel.id, hotel]))
  return [...new Set(choices)].flatMap(id => { const hotel = unique.get(id); return hotel ? [hotel] : [] }).slice(0, 3)
}
export function stayDisplayName(draft: ItineraryDraft, location: string, propertyType: 'Hotel' | 'Houseboat' = 'Hotel') {
  const naming = draft.hotelNames[stayChoiceKey(location, propertyType)]
  return naming && !naming.useCategory && naming.name.trim() ? naming.name.trim()
    : `${itineraryTierNames[stayHotelTier(draft, location, propertyType)]} ${propertyType.toLowerCase()}`
}
export function destinationImages(name: string) {
  const place = destinationByName(name)
  const { roomOne: _roomOne, roomTwo: _roomTwo, ...scenery } = kashmirPhotoGallery
  return [...new Set([place?.image ?? kashmirPhotoGallery.valleyRiver.image, ...(place?.additionalPhotos?.map(photo => photo.image) ?? []), ...Object.values(scenery).map(photo => photo.image)])]
}
