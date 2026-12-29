const storageKey = 'avelof-trip-name'

export function readSavedTripName(): string {
  try {
    return localStorage.getItem(storageKey) ?? ''
  } catch {
    return ''
  }
}

export function saveTripName(name: string) {
  try {
    localStorage.setItem(storageKey, name)
  } catch {
    // Storage can be blocked in private browsing; the name still works for this visit.
  }
}
