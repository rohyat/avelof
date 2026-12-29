// Sharing options for a group. Every option fills its rooms exactly; single-person rooms are never offered.
// A triple sharing room is a double room with an extra bed.
export const roomShareCapacity = { double: 2, triple: 3, family: 4 } as const

export type RoomShare = keyof typeof roomShareCapacity

export interface RoomAllocation {
  share: RoomShare
  count: number
}

export interface RoomCombination {
  id: string
  label: string
  roomCount: number
  rooms: RoomAllocation[]
}

const shareLabels: Record<RoomShare, [singular: string, plural: string]> = {
  double: ['double room', 'double rooms'],
  triple: ['triple sharing room (double room with extra bed)', 'triple sharing rooms (double rooms with extra bed)'],
  family: ['quad sharing family room', 'quad sharing family rooms'],
}

export function roomCombinations(people: number): RoomCombination[] {
  if (!Number.isInteger(people) || people < 2) return []

  const combinations: RoomCombination[] = []

  for (let family = 0; family * roomShareCapacity.family <= people; family += 1) {
    for (let triple = 0; family * roomShareCapacity.family + triple * roomShareCapacity.triple <= people; triple += 1) {
      const remaining = people - family * roomShareCapacity.family - triple * roomShareCapacity.triple
      if (remaining % roomShareCapacity.double !== 0) continue

      const allocations: RoomAllocation[] = [
        { share: 'double', count: remaining / roomShareCapacity.double },
        { share: 'triple', count: triple },
        { share: 'family', count: family },
      ]
      const rooms = allocations.filter((room) => room.count > 0)

      combinations.push({
        id: rooms.map((room) => `${room.share}-${room.count}`).join('_'),
        label: rooms.map((room) => `${room.count} ${shareLabels[room.share][room.count === 1 ? 0 : 1]}`).join(' + '),
        roomCount: rooms.reduce((total, room) => total + room.count, 0),
        rooms,
      })
    }
  }

  return combinations
}
