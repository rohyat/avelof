import type { Hotel } from '../types'

const categoryRanks: Record<string, number> = {
  Premium: 1,
  'Premium - 3-star': 1,
  'Premium Houseboat': 1,
  'Premium Plus': 2,
  'Classic - 4-star': 3,
  Diamond: 3,
  'Premium - 4-star': 4,
  Luxury: 5,
  'Luxury - 5-star': 5,
  'Luxury Houseboat': 5,
}

const featuredLocations = ['pahalgam', 'gulmarg', 'srinagar', 'sonamarg']
const locationAliases: Record<string, string> = { sonmarg: 'sonamarg' }

function featuredLocationKey(location: string) {
  const key = location.trim().toLowerCase()
  return locationAliases[key] ?? key
}

export function selectFeaturedHotels<T extends Pick<Hotel, 'id' | 'category' | 'location' | 'price'>>(hotels: readonly T[]): T[] {
  const ranked = hotels.filter((hotel) => (categoryRanks[hotel.category] ?? 0) > 0 && featuredLocations.includes(featuredLocationKey(hotel.location)))
    .sort((a, b) => categoryRanks[b.category] - categoryRanks[a.category] || (a.price > 0 ? a.price : Number.MAX_SAFE_INTEGER) - (b.price > 0 ? b.price : Number.MAX_SAFE_INTEGER) || a.id.localeCompare(b.id))
  const winners = new Map<string, T>()
  for (const hotel of ranked) {
    const key = featuredLocationKey(hotel.location)
    if (!winners.has(key)) winners.set(key, hotel)
  }
  return featuredLocations.flatMap((key) => winners.get(key) ?? [])
}
