import { destinationOptions, isSrinagarExcursion } from './destinationOptions.ts'

export const comfortDefaultPlaceIds = ['srinagar', 'gulmarg', 'pahalgam']
export const classicDefaultPlaceIds = ['srinagar', 'sonamarg', 'gulmarg', 'pahalgam']

export type ValleyRoute = 'comfort' | 'gulmarg-pahalgam' | 'pahalgam-gulmarg'

export function defaultPlaceIdsForDays(days: number) {
  return days === 6 ? classicDefaultPlaceIds : comfortDefaultPlaceIds
}

export function isDefaultPlaceSelection(ids: string[]) {
  const selected = new Set(ids)
  return [comfortDefaultPlaceIds, classicDefaultPlaceIds].some((defaults) => defaults.length === selected.size && defaults.every((id) => selected.has(id)))
}

export function itineraryStops(ids: string[], days: number, valleyRoute: ValleyRoute = 'gulmarg-pahalgam') {
  const selected = new Set(ids)
  const dayTrips = destinationOptions
    .filter((place) => selected.has(place.id) && !['srinagar', 'gulmarg', 'pahalgam', 'gurez'].includes(place.id))
    .map((place) => place.id)
  const gurez = selected.has('gurez') ? ['gurez', 'gurez', 'srinagar'] : []
  const valleyStops = valleyRoute === 'pahalgam-gulmarg' ? ['pahalgam', 'gulmarg'] : ['gulmarg', 'pahalgam']
  const selectedValleyStops = valleyStops.filter((id) => selected.has(id))
  const comfortPlan = days === 5 && valleyRoute === 'comfort'
  const gulmargDayTrip = comfortPlan && selected.has('gulmarg') ? ['gulmarg'] : []

  return [
    'srinagar',
    ...dayTrips,
    ...gurez,
    ...gulmargDayTrip,
    ...(comfortPlan ? selectedValleyStops.filter((id) => id === 'pahalgam') : selectedValleyStops),
    'srinagar',
  ]
}

export function overnightOptions(destinationId: string, nextDestinationId?: string, originId?: string) {
  if (destinationId === 'gurez') return ['gurez']
  if (nextDestinationId && (isSrinagarExcursion(nextDestinationId) || nextDestinationId === 'gurez')) return ['srinagar']
  if (['gulmarg', 'pahalgam'].includes(originId ?? '') && originId !== destinationId && ['gulmarg', 'pahalgam'].includes(destinationId)) return [destinationId]
  if (isSrinagarExcursion(destinationId) || !['gulmarg', 'pahalgam'].includes(destinationId)) return ['srinagar']
  return ['srinagar', destinationId]
}

export function defaultOvernightLocation(destinationId: string, days: number, valleyRoute: ValleyRoute = 'gulmarg-pahalgam') {
  if (destinationId === 'gurez') return 'gurez'
  if (destinationId === 'pahalgam') return 'pahalgam'
  if (destinationId === 'gulmarg' && (days !== 5 || valleyRoute !== 'comfort')) return 'gulmarg'
  return 'srinagar'
}