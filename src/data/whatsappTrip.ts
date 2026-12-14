import { kashmirPhotoGallery } from './kashmirPhotoGallery'
import { rentalCars } from './catalog'
import { providedDestinationPhotos } from './previewPhotos'
import { vehiclePhotos } from './vehiclePhotos'

export const tripVehiclePhotoOverrides: Readonly<Record<string, { image: string; author: string; license: string; licenseUrl: string; source: string }>> = {
  innova: vehiclePhotos['innova-crysta'],
  'innova-crysta': vehiclePhotos.innova,
}

export const tripPlacePhotoOverrides: Readonly<Record<string, string>> = {
  pahalgam: providedDestinationPhotos.yusmarg,
  yusmarg: providedDestinationPhotos.pahalgam,
  manasbal: '/images/destinations/manasbal-lake.jpg',
  'kokernag-achabal-verinag': '/images/destinations/pahalgam-preview.webp',
}

export const tripStayStyles = [
  {
    id: 'budget',
    name: 'Budget-friendly',
    description: 'Comfort for less.',
    image: '/images/destinations/budget-room-example.jpg',
    stars: '2-star hotels',
    features: ['Simple rooms', 'Core comforts', 'Value rates', 'Local base'],
  },
  {
    id: 'premium',
    name: 'Premium',
    description: 'Enhanced comfort.',
    image: kashmirPhotoGallery.roomTwo.image,
    stars: '3-star to 4-star hotels',
    features: ['Restful rooms', 'Modern extras', 'Refined style', 'Smart value'],
  },
  {
    id: 'luxury',
    name: 'Luxury',
    description: 'Exceptional comfort.',
    image: '/images/destinations/luxury-room-example.jpg',
    stars: '4-star to 5-star hotels',
    features: ['Elevated comfort', 'Spacious suites', 'Premium amenities', 'Memorable stays'],
  },
] as const

export type TripStayStyle = typeof tripStayStyles[number]['id']
export const tripTransferCities = ['Jammu / Katra', 'Srinagar'] as const

export function tripDurationOptionsForPlaces(placeIds: string[]) {
  if (placeIds.length < 4) return []
  const gurezExtension = placeIds.includes('gurez') ? 2 : 0
  const baseDurations: [number, number][] = placeIds.length === 4
    ? [[5, 4], [6, 5]]
    : [[placeIds.length + 2, placeIds.length + 1]]
  return baseDurations.map(([days, nights]) => `${days + gurezExtension} days / ${nights + gurezExtension} nights`)
}

export function whatsappVehiclesForTravellers(travellers: number) {
  const categories = travellers <= 3
    ? ['swift-dzire', 'innova', 'innova-crysta']
    : travellers <= 6
      ? ['ertiga', 'innova', 'innova-crysta']
      : travellers <= 12
        ? ['tempo-traveller', 'tempo-traveller-14', 'tempo-traveller-20', 'urbania']
        : ['tempo-traveller', 'tempo-traveller-14', 'tempo-traveller-20', 'urbania', 'bus-26']
  return rentalCars.filter((car) => categories.includes(car.id) && car.seats >= travellers)
}

export function whatsappCabOptions(placeIds: string[]) {
  const options = []
  if (placeIds.includes('pahalgam')) options.push({
    id: 'pahalgam',
    label: 'Add a local union cab in Pahalgam',
    description: 'For Aru Valley, Betaab Valley and Chandanwari. Local access rules and route availability must be confirmed.',
  })
  const snowPlaces = ['Gulmarg', 'Sonamarg'].filter((place) => placeIds.includes(place.toLowerCase()))
  if (snowPlaces.length) options.push({
    id: 'snow-chain',
    label: `Ask about chain vehicles or local union cabs in ${snowPlaces.join(' and ')}`,
    description: 'During heavy snow or extreme weather, a vehicle fitted with snow chains or a local cab may be needed. Requirements depend on road conditions and local rules.',
  })
  return options
}
