import type { Hotel } from '../types'

const featuredLocations = ['pahalgam', 'gulmarg', 'srinagar', 'sonamarg']
const locationAliases: Record<string, string> = { sonmarg: 'sonamarg' }

function featuredLocationKey(location: string) {
  const key = location.trim().toLowerCase()
  return locationAliases[key] ?? key
}

export function selectFeaturedHotels<T extends Pick<Hotel, 'id' | 'location'>>(hotels: readonly T[], random: () => number = Math.random): T[] {
  return featuredLocations.flatMap((key) => {
    const options = hotels.filter((hotel) => featuredLocationKey(hotel.location) === key)
    return options.length ? [options[Math.floor(random() * options.length)]] : []
  })
}
