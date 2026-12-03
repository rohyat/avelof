import { destinations } from './catalog.ts'

export const combinedExcursionId = 'aharbal-peer-ki-gali'
export const southernSpringsExcursionId = 'kokernag-achabal-verinag'
export const srinagarExcursionIds = [combinedExcursionId, southernSpringsExcursionId] as const

export function isSrinagarExcursion(id: string) {
  return (srinagarExcursionIds as readonly string[]).includes(id)
}

export function destinationOptionId(id: string) {
  if (id === 'aharbal' || id === 'peer-ki-gali') return combinedExcursionId
  if (['kokernag', 'achabal', 'achal', 'verinag'].includes(id)) return southernSpringsExcursionId
  return id
}

const aharbal = destinations.find((place) => place.id === 'aharbal')!
const peerKiGali = destinations.find((place) => place.id === 'peer-ki-gali')!

export const destinationOptions = destinations.filter((place) => place.id !== 'aharbal').map((place) => {
  if (place.id === 'peer-ki-gali') return {
    ...aharbal,
    id: combinedExcursionId,
    name: 'Peer Ki Gali & Aharbal Waterfall',
    aliases: ['Aharbal Waterfall and Peer Ki Gali', aharbal.name, ...aharbal.aliases, peerKiGali.name, ...peerKiGali.aliases],
    count: 'Waterfall & mountain pass',
    distance: `${aharbal.distance} to Aharbal; ${peerKiGali.distance} to Peer Ki Gali`,
    travelTime: `${aharbal.travelTime} to Aharbal; ${peerKiGali.travelTime} to Peer Ki Gali`,
    maxDriveHours: peerKiGali.maxDriveHours,
    detail: 'A long combined day from Srinagar, visiting Aharbal Waterfall and Peer Ki Gali before returning to Srinagar. Road access, weather and a local feasibility check are essential.',
    suggestedVisit: '1 full day, starting and ending in Srinagar',
    season: peerKiGali.season,
    accessNote: `${aharbal.accessNote} ${peerKiGali.accessNote}`,
    attractions: [
      aharbal.attractions[0],
      peerKiGali.attractions[0],
      { name: 'Mughal Road viewpoints', detail: 'Scenic stops on the Shopian approach, only where parking is safe and permitted.' },
      aharbal.attractions[1],
      { name: 'Dubjan', detail: 'Forest and river scenery along the Shopian approach.' },
    ],
    includedPlaces: [aharbal, peerKiGali],
  }

  if (place.id === 'kokernag') return {
    ...place,
    id: southernSpringsExcursionId,
    name: 'Kokernag, Achabal & Verinag',
    aliases: [...place.aliases, 'Kokernag & Achal', 'Achabal', 'Achal', 'Verinag', 'Vernag'],
    count: 'Southern Kashmir loop',
    distance: '76 km to Kokernag; route continues via Achabal and Verinag',
    travelTime: '2-2.5 hours to Kokernag; allow extra time for the loop',
    maxDriveHours: 5,
    detail: 'A full-day southern Kashmir excursion linking Kokernag spring and gardens, Achabal Mughal Garden, and Verinag Spring and Garden. Stop order depends on road conditions and available time.',
    suggestedVisit: 'Full day for all three stops',
    accessNote: 'These are separate locations. Confirm the route order, total driving time and seasonal access before finalizing the day.',
    attractions: [
      { name: 'Kokernag Spring and Garden', detail: 'Visit the spring, stream and landscaped garden.' },
      { name: 'Achabal Mughal Garden', detail: 'Explore the historic garden and its water channels.' },
      { name: 'Verinag Spring and Garden', detail: 'See the spring and the garden complex built around it.' },
      { name: 'Southern valley scenery', detail: 'Enjoy the rural and mountain scenery between the three locations.' },
      { name: 'Garden walks', detail: 'Allow time to walk each site at a comfortable pace.' },
    ],
    includedPlaces: [place],
  }

  return { ...place, includedPlaces: [place] }
})