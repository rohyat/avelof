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

export function selectFeaturedHotels<T extends Pick<Hotel, 'id' | 'category' | 'location' | 'price'>>(hotels: readonly T[]): T[] {
  const ranked = hotels.filter((hotel) => (categoryRanks[hotel.category] ?? 0) > 0)
    .sort((a, b) => categoryRanks[b.category] - categoryRanks[a.category] || (a.price > 0 ? a.price : Number.MAX_SAFE_INTEGER) - (b.price > 0 ? b.price : Number.MAX_SAFE_INTEGER) || a.id.localeCompare(b.id))
  const locations = new Set<string>()
  return ranked.filter((hotel) => {
    const location = hotel.location.trim().toLowerCase()
    if (locations.has(location)) return false
    locations.add(location)
    return true
  }).slice(0, 3)
}
