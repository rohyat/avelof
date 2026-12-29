import { Children, useEffect, useRef, useState } from 'react'
import type { MouseEvent, ReactNode } from 'react'
import { ArrowLeft, ArrowRight, FileDown, MapPin, MoonStar, Sparkles } from 'lucide-react'
import DateInput from './DateInput'
import CallAssistance from './CallAssistance'
import { Link } from 'react-router-dom'
import { rentalCars } from '../data/catalog'
import { destinationOptionId, destinationOptions, isSrinagarExcursion } from '../data/destinationOptions'
import { classicDefaultPlaceIds, comfortDefaultPlaceIds, defaultOvernightLocation, defaultPlaceIdsForDays, isDefaultPlaceSelection, itineraryStops, overnightOptions, type ValleyRoute } from '../data/tripPlannerItinerary'
import { clearSavedTripPlan, tripPlanStorageKey, tripReturnStorageKey } from '../services/tripPlanStorage'
import { hotelExtraBedPrice, hotelNightlyPrice, hotelRoomPriceOnRequest, hotelsInLocation, includedHotelMeals, selectedHotelRoom, useRegisteredHotels } from '../services/hotelService'
import type { Hotel, PreparedRequest } from '../types'
import HotelRates from './HotelRates'
import OfferPrice from './OfferPrice'
import DestinationPhotos from './DestinationPhotos'
import RotatingPhotos from './RotatingPhotos'
import TripPlannerSteps from './TripPlannerSteps'
import { hotelRoomOccupancy, hotelRoomRateBasis, minimumHotelRooms, roomDetailsOnRequest } from '../data/hotelRegistration'
import NumberStepper from './NumberStepper'
import { roomCombinations } from '../data/roomCombinations'
import { EnquiryForm } from './BookingModal'
import { SubmissionSuccess } from './SubmissionFeedback'
import { hotelCategoryLabel, hotelLocationLabel } from '../data/hotelRegistration'
import { enquiryPath } from '../services/bookingService'
import { activitiesForPlaces, formatSelectedActivities } from '../data/activities'
import ActivityChoices from './ActivityChoices'
import { unionCabOptions, unionCabsForPlaces, unionCabRefundNote } from '../data/unionCabs'
import DownloadItineraryPdfButton from './DownloadItineraryPdfButton'
import type { ItineraryPdfData } from '../services/itineraryPdf'

interface DayPlan {
  routeTo?: string
  stayAt?: string
  hotelId?: string
  breakfast?: boolean
  dinner?: boolean
  extraBed?: boolean
  roomType?: string
  roomCount?: string
}

interface SavedTripPlan {
  savedAt: number
  startDate: string
  endDate: string
  plans: DayPlan[]
  vehicleId?: string
  placeIds?: string[]
  step?: number
  stepVersion?: number
  roomComboId?: string
  adults?: string
  children?: string
  activityIds?: string[]
  unionCabIds?: string[]
  valleyRoute?: ValleyRoute
}

interface TripPlannerProps {
  sectionId?: string
}

const plannerStops = destinationOptions
const srinagarExcursions = new Set(['sonamarg', 'doodhpathri', 'yusmarg', 'manasbal', 'dachigam', 'wular', ...destinationOptions.filter((place) => isSrinagarExcursion(place.id)).map((place) => place.id)])
const tripPlanLifetime = 24 * 60 * 60 * 1000

function placeDays(id: string) {
  return id === 'gurez' ? 3 : 1
}

function localDateValue(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function todayDateValue() {
  return localDateValue(new Date())
}

function validDateValue(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T12:00:00`)
  return Number.isFinite(date.getTime()) && localDateValue(date) === value
}

function readTripPlan(sectionId: string): SavedTripPlan {
  const emptyPlan = { savedAt: Date.now(), startDate: '', endDate: '', plans: [] }
  try {
    const storageKey = tripPlanStorageKey(sectionId)
    const returnSection = sessionStorage.getItem(tripReturnStorageKey)
    if (returnSection !== sectionId) {
      sessionStorage.removeItem(storageKey)
      return emptyPlan
    }
    sessionStorage.removeItem(tripReturnStorageKey)
    const saved = sessionStorage.getItem(storageKey)
    if (!saved) return emptyPlan
    if (saved.length > 32768) {
      sessionStorage.removeItem(storageKey)
      return emptyPlan
    }
    const parsed = JSON.parse(saved) as Partial<SavedTripPlan>
    if (!parsed || typeof parsed !== 'object' || typeof parsed.savedAt !== 'number' || !Number.isFinite(parsed.savedAt) || parsed.savedAt > Date.now() || Date.now() - parsed.savedAt > tripPlanLifetime || typeof parsed.startDate !== 'string' || typeof parsed.endDate !== 'string' || !Array.isArray(parsed.plans) || parsed.plans.length > 31) {
      sessionStorage.removeItem(storageKey)
      return emptyPlan
    }
    const today = todayDateValue()
    const dateDifference = parsed.startDate && parsed.endDate
      ? Math.round((new Date(`${parsed.endDate}T12:00:00`).getTime() - new Date(`${parsed.startDate}T12:00:00`).getTime()) / 86400000)
      : 0
    if ((parsed.startDate || parsed.endDate) && (!validDateValue(parsed.startDate) || !validDateValue(parsed.endDate) || parsed.startDate < today || parsed.endDate <= parsed.startDate || dateDifference > 30)) {
      sessionStorage.removeItem(storageKey)
      return emptyPlan
    }
    const plans = parsed.plans.map((plan): DayPlan => {
      if (!plan || typeof plan !== 'object') return {}
      const saved = plan as DayPlan
      return {
        routeTo: plannerStops.some((place) => place.id === saved.routeTo) ? saved.routeTo : undefined,
        stayAt: plannerStops.some((place) => place.id === saved.stayAt) ? saved.stayAt : undefined,
        hotelId: typeof saved.hotelId === 'string' && /^[a-f0-9-]{36}$/.test(saved.hotelId) ? saved.hotelId : undefined,
        breakfast: saved.breakfast === true,
        dinner: saved.dinner === true,
        extraBed: saved.extraBed === true,
        roomType: typeof saved.roomType === 'string' && saved.roomType.length <= 100 ? saved.roomType : undefined,
        roomCount: typeof saved.roomCount === 'string' && /^[1-9]\d?$|^100$/.test(saved.roomCount) ? saved.roomCount : undefined,
      }
    })
    const placeIds = Array.isArray(parsed.placeIds) ? [...new Set(parsed.placeIds.filter((id): id is string => typeof id === 'string').map(destinationOptionId).filter((id) => plannerStops.some((place) => place.id === id)))] : []
    const restoredStep = parsed.stepVersion === 3 ? parsed.step : parsed.stepVersion === 2 ? (typeof parsed.step === 'number' && parsed.step >= 3 ? parsed.step + 1 : parsed.step) : parsed.step === 1 ? 2 : parsed.step === 2 ? 4 : 0
    const savedActivityIds = Array.isArray(parsed.activityIds) ? parsed.activityIds.filter((id): id is string => typeof id === 'string') : []
    const activityIds = activitiesForPlaces(placeIds).filter((activity) => savedActivityIds.includes(activity.id)).map((activity) => activity.id)
    const unionCabIds = unionCabsForPlaces(Array.isArray(parsed.unionCabIds) ? parsed.unionCabIds.filter((id): id is string => typeof id === 'string') : [], placeIds).map((option) => option.id)
    return { savedAt: parsed.savedAt, startDate: parsed.startDate, endDate: parsed.endDate, plans, placeIds, activityIds, unionCabIds, valleyRoute: parsed.valleyRoute === 'pahalgam-gulmarg' ? 'pahalgam-gulmarg' : parsed.valleyRoute === 'comfort' || dateDifference === 4 && isDefaultPlaceSelection(placeIds) ? 'comfort' : 'gulmarg-pahalgam', roomComboId: typeof parsed.roomComboId === 'string' && parsed.roomComboId.length <= 100 ? parsed.roomComboId : '', adults: typeof parsed.adults === 'string' && /^(?:[1-9]\d?|100)$/.test(parsed.adults) ? parsed.adults : '2', children: typeof parsed.children === 'string' && /^(?:0|[1-9]\d?|100)$/.test(parsed.children) ? parsed.children : '0', step: restoredStep === 1 || restoredStep === 2 || restoredStep === 3 || restoredStep === 4 ? restoredStep : 0, vehicleId: rentalCars.some((car) => car.id === parsed.vehicleId) || typeof parsed.vehicleId === 'string' && /^[a-f0-9-]{36}$/.test(parsed.vehicleId) ? parsed.vehicleId : undefined }
  } catch {
    clearSavedTripPlan(sectionId)
    return emptyPlan
  }
}

function saveTripPlan(sectionId: string, plan: Omit<SavedTripPlan, 'savedAt'>) {
  sessionStorage.setItem(tripPlanStorageKey(sectionId), JSON.stringify({ ...plan, savedAt: Date.now() }))
}

function addDays(date: string, days: number) {
  const next = new Date(`${date}T12:00:00`)
  next.setDate(next.getDate() + days)
  return `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}-${String(next.getDate()).padStart(2, '0')}`
}

function formatDate(date: string) {
  return new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(`${date}T12:00:00`))
}

function stopName(id: string) {
  return plannerStops.find((place) => place.id === id)?.name ?? id
}

function dayRouteLabel(day: { origin: string; routeTo: string; stayAt: string; routeStops: string[] }, index: number, totalDays: number) {
  if (index === 0) return 'Arrival in Srinagar'
  if (index === totalDays - 1) return day.origin === 'srinagar' ? 'Departure from Srinagar' : `${stopName(day.origin)} to Srinagar for departure`
  if (day.routeTo !== day.origin && day.stayAt === day.origin && (srinagarExcursions.has(day.routeTo) || day.routeTo === 'gulmarg' && day.origin === 'srinagar')) return `${stopName(day.origin)} to ${stopName(day.routeTo)} day trip, return to ${stopName(day.origin)}`
  return day.origin === day.routeTo ? `Explore ${stopName(day.origin)} locally` : day.routeStops.map(stopName).join(' to ')
}

function hotelsAt(locationId: string, availableHotels: Hotel[]) {
  return hotelsInLocation(availableHotels, [stopName(locationId)])
}

function SwipeRail({ label, className, children }: { label: string; className: string; children: ReactNode }) {
  const railRef = useRef<HTMLDivElement>(null)
  const count = Children.count(children)
  const [activeIndex, setActiveIndex] = useState(0)

  useEffect(() => {
    const rail = railRef.current
    if (!rail) return
    let frame = 0
    const syncActiveSlide = () => {
      if (frame) return
      frame = requestAnimationFrame(() => {
        frame = 0
        const railBounds = rail.getBoundingClientRect()
        const railCenter = railBounds.left + rail.clientWidth / 2
        const slides = Array.from(rail.children) as HTMLElement[]
        const closestIndex = slides.reduce((closest, slide, index) => {
          const bounds = slide.getBoundingClientRect()
          const distance = Math.abs(bounds.left + bounds.width / 2 - railCenter)
          const closestBounds = slides[closest].getBoundingClientRect()
          const closestDistance = Math.abs(closestBounds.left + closestBounds.width / 2 - railCenter)
          return distance < closestDistance ? index : closest
        }, 0)
        setActiveIndex(closestIndex)
      })
    }
    rail.addEventListener('scroll', syncActiveSlide, { passive: true })
    const resizeObserver = new ResizeObserver(syncActiveSlide)
    resizeObserver.observe(rail)
    syncActiveSlide()
    return () => {
      if (frame) cancelAnimationFrame(frame)
      rail.removeEventListener('scroll', syncActiveSlide)
      resizeObserver.disconnect()
    }
  }, [count])

  function scrollToSlide(index: number) {
    const rail = railRef.current
    const slide = rail?.children[index]
    if (!rail || !(slide instanceof HTMLElement)) return
    const railBounds = rail.getBoundingClientRect()
    const slideBounds = slide.getBoundingClientRect()
    const paddingLeft = Number.parseFloat(getComputedStyle(rail).paddingLeft) || 0
    rail.scrollTo({ left: rail.scrollLeft + slideBounds.left - railBounds.left - paddingLeft, behavior: 'smooth' })
    setActiveIndex(index)
  }

  function handleTileClick(event: MouseEvent<HTMLDivElement>) {
    const rail = railRef.current
    if (!rail) return
    const target = event.target
    if (!(target instanceof Element)) return
    const slide = target.closest('.planner-swipe-slide')
    if (slide?.parentElement === rail) setActiveIndex(Array.from(rail.children).indexOf(slide))
  }

  return <>
    <div ref={railRef} className={`${className} planner-swipe-rail`} role="group" aria-label={label} onClickCapture={handleTileClick}>
      {Children.map(children, (child) => <div className="planner-swipe-slide">{child}</div>)}
    </div>
    <div className="planner-swipe-dots" role="group" aria-label={`${label} pages`}>
      {Array.from({ length: count }, (_, index) => <button
        className={`planner-swipe-dot${activeIndex === index ? ' is-active' : ''}`}
        type="button"
        key={`${label}-${index}`}
        aria-label={`Show ${label.toLowerCase()} ${index + 1} of ${count}`}
        aria-current={activeIndex === index ? 'true' : undefined}
        onClick={() => scrollToSlide(index)}
      />)}
    </div>
  </>
}

export default function TripPlanner({ sectionId = 'custom-trip' }: TripPlannerProps) {
  const registered = useRegisteredHotels(true)
  const availableHotels = registered.hotels
  const plannerVehicles = rentalCars.filter((car) => car.category !== 'Tempo Traveller' || car.id === 'tempo-traveller')
  const [savedPlan] = useState(() => readTripPlan(sectionId))
  const savedDurationDays = savedPlan.startDate && savedPlan.endDate
    ? Math.round((new Date(`${savedPlan.endDate}T12:00:00`).getTime() - new Date(`${savedPlan.startDate}T12:00:00`).getTime()) / 86400000) + 1
    : 0
  const [startDate, setStartDate] = useState(savedPlan.startDate)
  const [endDate, setEndDate] = useState(savedPlan.endDate)
  const [plans, setPlans] = useState<DayPlan[]>(savedPlan.plans)
  const [adults, setAdults] = useState(savedPlan.adults ?? '2')
  const [children, setChildren] = useState(savedPlan.children ?? '0')
  const people = Number(adults) + Number(children)
  const validGuests = /^(?:[1-9]\d?|100)$/.test(adults) && /^(?:0|[1-9]\d?|100)$/.test(children) && people <= 100
  const recommendedVehicle = [...rentalCars].filter((car) => car.seats >= people).sort((a, b) => a.seats - b.seats || a.price - b.price)[0]
  const roomOptions = roomCombinations(people)
  const [roomComboId, setRoomComboId] = useState(savedPlan.roomComboId ?? '')
  const selectedRoomOption = roomOptions.find((option) => option.id === roomComboId) ?? roomOptions[0]
  const [vehicleId, setVehicleId] = useState(rentalCars.some((car) => car.id === savedPlan.vehicleId) ? savedPlan.vehicleId! : rentalCars[0].id)
  const [placeIds, setPlaceIds] = useState<string[]>(() => {
    const savedPlaces = savedPlan.placeIds ?? comfortDefaultPlaceIds
    return savedDurationDays === 6 && isDefaultPlaceSelection(savedPlaces) ? classicDefaultPlaceIds : savedPlaces
  })
  const [valleyRoute, setValleyRoute] = useState<ValleyRoute>(savedPlan.valleyRoute ?? (savedDurationDays === 5 ? 'comfort' : 'gulmarg-pahalgam'))
  const [activityIds, setActivityIds] = useState<string[]>(savedPlan.activityIds ?? [])
  const selectedActivities = formatSelectedActivities(activityIds, placeIds)
  const [unionCabIds, setUnionCabIds] = useState<string[]>(savedPlan.unionCabIds ?? [])
  const unionCabRequests = unionCabsForPlaces(unionCabIds, placeIds).map((option) => `${option.label}. ${option.description}`).join('\n')
  const [placeNotice, setPlaceNotice] = useState<string | { text: string }>('')
  const [step, setStep] = useState(savedPlan.step ?? 0)
  const [receipt, setReceipt] = useState<PreparedRequest | null>(null)
  const [submittedTripPdfData, setSubmittedTripPdfData] = useState<ItineraryPdfData | null>(null)
  const [enquiryFields, setEnquiryFields] = useState<Record<string, string>>({})
  const [submitting, setSubmitting] = useState(false)
  const plannerRef = useRef<HTMLDivElement>(null)
  const placeNoticeRef = useRef<HTMLParagraphElement>(null)
  const selectedVehicle = rentalCars.find((car) => car.id === vehicleId) ?? rentalCars[0]
  const [minDate] = useState(() => {
    return todayDateValue()
  })
  const dateDifference = startDate && endDate
    ? Math.round((new Date(`${endDate}T12:00:00`).getTime() - new Date(`${startDate}T12:00:00`).getTime()) / 86400000)
    : -1
  const tripDays = dateDifference > 0 && dateDifference <= 30 ? dateDifference + 1 : 0
  const nights = Math.max(0, tripDays - 1)
  const vehicleTotal = selectedVehicle.price * tripDays
  const scheduledStops = itineraryStops(placeIds, tripDays, valleyRoute)
  const usedPlaceDays = scheduledStops.length
  const capacityError = tripDays > 0 && usedPlaceDays > nights
    ? `Not enough days for your selected places. Please increase your trip to at least ${usedPlaceDays + 1} days (${usedPlaceDays} nights), or remove a place. This includes a Srinagar arrival day and a departure day. Gurez needs 3 days with 2 nights in Gurez.`
    : ''
  const noticeText = typeof placeNotice === 'string' ? placeNotice : placeNotice.text
  const selectionError = capacityError || noticeText
  const showDateChange = Boolean(capacityError) || typeof placeNotice !== 'string'
  const dayPlans = Array.from({ length: capacityError ? 0 : tripDays }).reduce<Array<DayPlan & { origin: string; routeTo: string; stayAt: string; routeStops: string[] }>>((days, _, index) => {
    const origin = index === 0 ? 'srinagar' : days[index - 1].stayAt
    const saved = plans[index] ?? {}
    const routeTo = index === tripDays - 1 ? 'srinagar' : scheduledStops[index] ?? 'srinagar'
    const options = overnightOptions(routeTo, index + 1 < tripDays - 1 ? scheduledStops[index + 1] : undefined, origin)
    const preferredStay = defaultOvernightLocation(routeTo, tripDays, valleyRoute)
    const stayAt = options.includes(saved.stayAt ?? '') ? saved.stayAt! : options.includes(preferredStay) ? preferredStay : options[0] ?? 'srinagar'
    const validHotel = hotelsAt(stayAt, availableHotels).some((hotel) => hotel.id === saved.hotelId)
    days.push({ origin, routeTo, stayAt, routeStops: [origin, routeTo], hotelId: validHotel ? saved.hotelId : undefined, breakfast: validHotel && saved.breakfast, dinner: validHotel && saved.dinner, extraBed: validHotel && saved.extraBed, roomType: validHotel ? saved.roomType : undefined, roomCount: validHotel && selectedRoomOption ? String(selectedRoomOption.roomCount) : undefined })
    return days
  }, [])
  const selectedStays = dayPlans.slice(0, -1).flatMap((day, index) => {
    const hotel = availableHotels.find((hotel) => hotel.id === day.hotelId)
    return hotel && !hotelRoomPriceOnRequest(hotel, day.roomType) ? [hotelNightlyPrice(hotel, Boolean(day.breakfast), Boolean(day.dinner), day.roomType, addDays(startDate, index), Boolean(day.extraBed)) * Number(day.roomCount ?? minimumHotelRooms(people, selectedHotelRoom(hotel, day.roomType)?.roomType))] : []
  })
  const quoteRequiredStays = dayPlans.slice(0, -1).filter((day) => {
    const hotel = availableHotels.find((hotel) => hotel.id === day.hotelId)
    return hotel && hotelRoomPriceOnRequest(hotel, day.roomType)
  }).length
  const hotelTotal = selectedStays.reduce((total, rate) => total + rate, 0)
  const pricedHotelTotal = selectedStays.length ? `₹${(Math.round(hotelTotal * 100) / 100).toLocaleString('en-IN')}` : 'No priced stays selected'
  const pendingNights = nights - selectedStays.length
  const stayOccupancyNote = `Room quantities cover ${people} people, including children: Family rooms cover 4 people; other room types cover 2 people.`
  const estimateSummary = `Vehicle + priced selected stays estimate: ₹${(Math.round((vehicleTotal + hotelTotal) * 100) / 100).toLocaleString('en-IN')}. Vehicle: ₹${vehicleTotal.toLocaleString('en-IN')}; priced selected stays: ${pricedHotelTotal} for ${selectedStays.length} of ${nights} nights.${quoteRequiredStays > 0 ? ` ${quoteRequiredStays} selected hotel ${quoteRequiredStays === 1 ? 'stay needs' : 'stays need'} a price quote and are not included.` : ''} ${stayOccupancyNote}${pendingNights > 0 ? ` ${pendingNights} unpriced or unselected hotel nights are not included.` : ''} Excludes optional extras and charges not included in the listed rates. Not a final quote.`

  useEffect(() => {
    try {
      saveTripPlan(sectionId, { startDate, endDate, plans, vehicleId, placeIds, activityIds, unionCabIds, valleyRoute, step, stepVersion: 3, adults, children, roomComboId })
    } catch {
      return
    }
  }, [endDate, plans, sectionId, startDate, vehicleId, placeIds, activityIds, unionCabIds, valleyRoute, step, adults, children, roomComboId])

  useEffect(() => () => {
    try {
      if (sessionStorage.getItem(tripReturnStorageKey) !== sectionId) clearSavedTripPlan(sectionId)
    } catch {
      return
    }
  }, [sectionId])

  function showPlaceError() {
    requestAnimationFrame(() => {
      placeNoticeRef.current?.focus({ preventScroll: true })
      placeNoticeRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    })
  }

  function preservePlanForHotelReturn(event: MouseEvent<HTMLAnchorElement>) {
    if (selectionError) {
      event.preventDefault()
      showPlaceError()
      return
    }
    try {
      saveTripPlan(sectionId, { startDate, endDate, plans, vehicleId, placeIds, activityIds, unionCabIds, valleyRoute, step, stepVersion: 3, adults, children, roomComboId })
      sessionStorage.setItem(tripReturnStorageKey, sectionId)
    } catch {
      return
    }
  }

  function updatePlan(index: number, next: DayPlan) {
    setPlans((current) => {
      const updated = [...current]
      updated[index] = next
      return updated
    })
  }

  function changeGuests(nextAdults: string, nextChildren: string) {
    setAdults(nextAdults)
    setChildren(nextChildren)
    setPlaceNotice('')
    setPlans((current) => current.map((plan) => ({ ...plan, roomCount: undefined })))
    const total = Number(nextAdults) + Number(nextChildren)
    const suggested = [...rentalCars].filter((car) => car.seats >= total).sort((a, b) => a.seats - b.seats || a.price - b.price)[0]
    if (suggested) setVehicleId(suggested.id)
  }

  function syncDefaultPlacesForDuration(days: number) {
    if (days !== 5 && days !== 6) return
    const defaultRoute = tripDays === 5 ? 'comfort' : 'gulmarg-pahalgam'
    if (days !== tripDays && valleyRoute === defaultRoute) setValleyRoute(days === 5 ? 'comfort' : 'gulmarg-pahalgam')
    const defaultSelection = isDefaultPlaceSelection(placeIds)
    if (!defaultSelection) return
    const nextPlaces = defaultPlaceIdsForDays(days)
    if (nextPlaces.length === placeIds.length && nextPlaces.every((id) => placeIds.includes(id))) return
    setPlaceIds(nextPlaces)
    setActivityIds((current) => activitiesForPlaces(nextPlaces).filter((activity) => current.includes(activity.id)).map((activity) => activity.id))
    setUnionCabIds((current) => unionCabsForPlaces(current, nextPlaces).map((option) => option.id))
  }

  function toggleDestination(id: string) {
    if (placeIds.includes(id)) {
      const nextPlaces = placeIds.filter((placeId) => placeId !== id)
      setPlaceIds(nextPlaces)
      setActivityIds(activitiesForPlaces(nextPlaces).filter((activity) => activityIds.includes(activity.id)).map((activity) => activity.id))
      setUnionCabIds(unionCabsForPlaces(unionCabIds, nextPlaces).map((option) => option.id))
      setPlaceNotice('')
      setPlans([])
      return
    }
    const nextPlaces = [...placeIds, id]
    const requiredNights = itineraryStops(nextPlaces, tripDays, valleyRoute).length
    if (requiredNights > nights) {
      setPlaceNotice({ text: `${stopName(id)} was not added. Please increase your trip to at least ${requiredNights + 1} days (${requiredNights} nights), or remove another place first.` })
      showPlaceError()
      return
    }
    setPlaceIds(nextPlaces)
    setPlaceNotice('')
    setPlans([])
  }

  function changeStartDate(value: string) {
    if (value && value < minDate) return
    if (!value) {
      setStartDate('')
      setEndDate('')
      setPlans([])
      setPlaceNotice('')
      return
    }
    setStartDate(value)
    setPlans([])
    const nextEnd = !endDate || endDate <= value || endDate > addDays(value, 30) ? addDays(value, 4) : endDate
    setEndDate(nextEnd)
    syncDefaultPlacesForDuration(Math.round((new Date(`${nextEnd}T12:00:00`).getTime() - new Date(`${value}T12:00:00`).getTime()) / 86400000) + 1)
    setPlaceNotice('')
  }

  function changeEndDate(value: string) {
    if (!value) {
      setEndDate('')
      setPlans([])
      setPlaceNotice('')
      return
    }
    if (!startDate || value <= startDate || value > addDays(startDate, 30)) return
    setEndDate(value)
    syncDefaultPlacesForDuration(Math.round((new Date(`${value}T12:00:00`).getTime() - new Date(`${startDate}T12:00:00`).getTime()) / 86400000) + 1)
    setPlans([])
    setPlaceNotice('')
  }

  function changeStep(next: number) {
    if (next > step && (!tripDays || next > 1 && (capacityError || placeIds.length === 0))) {
      setPlaceNotice(!tripDays ? 'Choose valid trip dates before continuing.' : capacityError || 'Choose at least one place to visit before continuing.')
      showPlaceError()
      return
    }
    if (next > step && (!validGuests || next > 2 && selectedVehicle.seats < people)) {
      setPlaceNotice(!validGuests ? 'Enter at least one adult and valid child counts, up to 100 people in total.' : 'Choose a vehicle with enough seats for everyone, including children. Contact AVELOF if you need multiple vehicles.')
      return
    }
    setPlaceNotice('')
    setStep(next)
    requestAnimationFrame(() => {
      plannerRef.current?.focus({ preventScroll: true })
      plannerRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' })
    })
  }

  function continueToEnquiry() {
    if (!tripDays) return
    if (!rentalCars.some((car) => car.id === vehicleId)) { setPlaceNotice('Your selected vehicle is unavailable. Please choose another vehicle.'); return }
    if (capacityError || placeIds.length === 0) {
      setPlaceNotice(capacityError || 'Please select at least one place to visit before continuing.')
      setStep(1)
      showPlaceError()
      return
    }
    if (!validGuests || selectedVehicle.seats < people) {
      setPlaceNotice('Check your guest counts, vehicle seats and room quantities. Enough seats and rooms are required for everyone, including children.')
      return
    }
    const itinerary = dayPlans.map((day, index) => {
      const date = formatDate(addDays(startDate, index))
      const route = dayRouteLabel(day, index, dayPlans.length)
      const overnight = index < dayPlans.length - 1 ? `; stay overnight in ${stopName(day.stayAt)}` : '; departure day'
      const selectedHotel = day.hotelId ? availableHotels.find((hotel) => hotel.id === day.hotelId) : undefined
      const room = selectedHotel ? selectedHotelRoom(selectedHotel, day.roomType) : undefined
      const rateOnRequest = Boolean(selectedHotel && hotelRoomPriceOnRequest(selectedHotel, room?.roomType))
      const rate = selectedHotel && !rateOnRequest ? hotelNightlyPrice(selectedHotel, Boolean(day.breakfast), Boolean(day.dinner), room?.roomType, addDays(startDate, index), Boolean(day.extraBed)) : 0
      const roomCount = Number(day.roomCount ?? minimumHotelRooms(people, room?.roomType))
      const included = selectedHotel?.registeredHotelId && !selectedHotel.mealOptionsAvailable && selectedHotel.breakfastPrice === undefined ? includedHotelMeals(selectedHotel) : { breakfast: day.breakfast, dinner: day.dinner }
      const mealCoverage = room?.roomType === roomDetailsOnRequest ? 'room occupancy to be confirmed' : included.breakfast || included.dinner ? `meals cover ${hotelRoomOccupancy(room?.roomType)} people per room per day` : 'no meals selected'
      const mealNote = selectedHotel ? `; breakfast: ${included.breakfast ? 'requested' : 'not requested'}; dinner: ${included.dinner ? 'requested' : 'not requested'}; ${mealCoverage}${day.extraBed && (selectedHotel.extraBedAvailable || hotelExtraBedPrice(selectedHotel)) ? '; extra bed requested in each room' : ''}${selectedHotel.registeredHotelId ? `; hotel ID: ${selectedHotel.registeredHotelId}` : ''}; hotel rate: ${rateOnRequest ? 'Price on request' : `₹${rate.toLocaleString('en-IN')} ${hotelRoomRateBasis(room?.roomType)}`}` : ''
      const hotelNote = index < dayPlans.length - 1 ? `; hotel: ${selectedHotel?.name ?? 'please recommend a stay'}${room ? `; room type: ${room.roomType}` : ''}${selectedHotel ? `; rooms: ${roomCount}; all rooms per night: ${rateOnRequest ? 'Price on request' : `₹${(Math.round(rate * roomCount * 100) / 100).toLocaleString('en-IN')}`}` : ''}${mealNote}` : ''
      return `Day ${index + 1} (${date}): ${route}${overnight}${hotelNote}.`
    }).join('\n')

    setSubmittedTripPdfData(tripPdfData)
    setEnquiryFields({
      adults, children,
      arrivalDate: startDate,
      departureDate: endDate,
      tripDays: String(tripDays),
      tripNights: String(nights),
      carRental: selectedVehicle.name,
      vehicleDailyRate: `₹${selectedVehicle.price.toLocaleString('en-IN')}`,
      vehicleRentalEstimate: `₹${vehicleTotal.toLocaleString('en-IN')} for ${tripDays} days; excludes hotel costs and optional extras`,
      placesToVisit: itinerary,
      selectedDestinations: placeIds.map(stopName).join(', '),
      ...(selectedActivities ? { selectedActivities } : {}),
      ...(unionCabRequests ? { unionCabRequests } : {}),
      planningNote: `${estimateSummary} Destination day allocations are provisional. Please confirm route order, travel times, access and destination-specific charges.`,
    })
    changeStep(5)
  }

  const tripPdfData: ItineraryPdfData = {
    title: 'Your Custom Kashmir Itinerary',
    subtitle: 'A trip plan shaped around your dates, places and preferences.',
    dates: tripDays ? `${formatDate(startDate)} - ${formatDate(endDate)} (${tripDays} days, ${nights} nights)` : undefined,
    guests: `${adults} ${Number(adults) === 1 ? 'adult' : 'adults'}${Number(children) > 0 ? `, ${children} ${Number(children) === 1 ? 'child' : 'children'}` : ''}`,
    overview: [`Places selected: ${placeIds.map(stopName).join(', ')}.`],
    days: dayPlans.map((day, index) => {
      const selectedHotel = day.hotelId ? availableHotels.find((hotel) => hotel.id === day.hotelId) : undefined
      const room = selectedHotel ? selectedHotelRoom(selectedHotel, day.roomType) : undefined
      const lastDay = index === dayPlans.length - 1
      const included = selectedHotel?.registeredHotelId && !selectedHotel.mealOptionsAvailable && selectedHotel.breakfastPrice === undefined
        ? includedHotelMeals(selectedHotel)
        : { breakfast: Boolean(day.breakfast), dinner: Boolean(day.dinner) }
      const stay = lastDay
        ? 'Departure day.'
        : `Overnight in ${stopName(day.stayAt)}${selectedHotel ? ` at ${selectedHotel.name}${room ? ` (${room.roomType} room)` : ''}, ${Number(day.roomCount ?? minimumHotelRooms(people, room?.roomType))} room(s)` : '; hotel recommendation requested'}.`
      const meals = selectedHotel ? ` Meals: breakfast ${included.breakfast ? 'requested' : 'not selected'}, dinner ${included.dinner ? 'requested' : 'not selected'}${day.extraBed && (selectedHotel.extraBedAvailable || hotelExtraBedPrice(selectedHotel)) ? '; extra bed requested in each room' : ''}.` : ''
      return {
        label: `Day ${index + 1} - ${formatDate(addDays(startDate, index))}`,
        title: dayRouteLabel(day, index, dayPlans.length),
        detail: `${stay}${meals}`,
      }
    }),
    stays: dayPlans.slice(0, -1).map((day, index) => {
      const selectedHotel = day.hotelId ? availableHotels.find((hotel) => hotel.id === day.hotelId) : undefined
      const room = selectedHotel ? selectedHotelRoom(selectedHotel, day.roomType) : undefined
      if (!selectedHotel) return `${formatDate(addDays(startDate, index))}: no hotel selected in ${stopName(day.stayAt)}; AVELOF recommendation requested.`
      const rateOnRequest = hotelRoomPriceOnRequest(selectedHotel, room?.roomType)
      const rate = rateOnRequest ? undefined : hotelNightlyPrice(selectedHotel, Boolean(day.breakfast), Boolean(day.dinner), room?.roomType, addDays(startDate, index), Boolean(day.extraBed))
      const rooms = Number(day.roomCount ?? minimumHotelRooms(people, room?.roomType))
      return `${formatDate(addDays(startDate, index))}: ${selectedHotel.name}, ${stopName(day.stayAt)}${room ? ` - ${room.roomType} room` : ''}, ${rooms} room(s). ${rate === undefined ? 'Price on request; not included in the estimate.' : `Selected rate: INR ${(rate * rooms).toLocaleString('en-IN')} for the night.`}`
    }),
    vehicle: `${selectedVehicle.name} - INR ${selectedVehicle.price.toLocaleString('en-IN')} per day, ${tripDays} days; vehicle estimate INR ${vehicleTotal.toLocaleString('en-IN')}.`,
    activities: selectedActivities ? selectedActivities.split('\n').filter(Boolean) : [],
    unionCabs: unionCabsForPlaces(unionCabIds, placeIds).map((option) => `${option.label}. ${option.description}`),
    estimate: `Vehicle plus priced selected stays estimate: INR ${(Math.round((vehicleTotal + hotelTotal) * 100) / 100).toLocaleString('en-IN')}. Priced selected stays: ${selectedStays.length ? `INR ${(Math.round(hotelTotal * 100) / 100).toLocaleString('en-IN')}` : 'none selected'}; cover ${selectedStays.length} of ${nights} nights. ${quoteRequiredStays > 0 ? `${quoteRequiredStays} selected stay(s) need a price quote. ` : ''}${pendingNights > 0 ? `${pendingNights} unpriced or unselected hotel night(s) are not included yet. ` : ''}Estimate only; not a final quote.`,
    inclusions: [
      `Requested private vehicle: ${selectedVehicle.name} for ${tripDays} days.`,
      `${selectedStays.length} selected hotel night(s); see the selected-stays section for details.`,
      'Only services explicitly listed in this plan are requested; final availability and inclusions are confirmed by AVELOF.',
    ],
    exclusions: [
      'Optional activity, guide, ticket and local-transfer costs unless specifically included in a confirmed quote.',
      'Hotel nights not selected in this itinerary.',
      'Flights and travel insurance.',
      'Union-cab charges are separate unless included in a confirmed quote.',
    ],
    notes: [
      'Day allocations and routes are provisional. Travel times, road access, local requirements and availability need confirmation.',
      'Requested activities are not bookings; activity availability and any separate charges must be confirmed.',
      'This PDF is a planning guide, not your final itinerary or a confirmed booking. AVELOF will help refine your choices and arrange the final trip.',
    ],
  }

  return <section className="custom-trip-section" id={sectionId}>
    {receipt && <SubmissionSuccess title="Enquiry saved"><p>Booking enquiry ID: <strong>{receipt.reference}</strong></p><p>Your enquiry has been saved. This is not a confirmed booking. AVELOF will help refine your selections and arrange a final itinerary with you.</p>{submittedTripPdfData && <DownloadItineraryPdfButton data={submittedTripPdfData} label="Download your trip PDF" />}</SubmissionSuccess>}
    <div className="page-width custom-trip-inner">
      <div className="custom-trip-intro">
        <p className="eyebrow">Customise your trip</p>
        <h2>Plan your trip,<br /><em>your way.</em></h2>
        <p>Choose your dates and places. We’ll shape a thoughtful itinerary around your interests, pace and stay preferences.</p>
      </div>

      <div ref={plannerRef} tabIndex={-1} className="trip-planner" aria-label="Customise your Kashmir journey">
        {registered.loading && <p role="status">Loading registered hotel options...</p>}
        {registered.error && <p className="enquiry-error" role="alert">{registered.error} <button type="button" className="text-link" onClick={registered.reload}>Retry loading hotels</button></p>}
        <div className="planner-heading">
          <div><span className="planner-kicker">CUSTOMIZE YOUR TRIP</span><h3>Build your trip.</h3></div>
          <span className="planner-local"><MapPin size={15} /> Planned with local care</span>
        </div>
        <TripPlannerSteps step={step} onStepChange={changeStep} disabled={submitting || Boolean(receipt)} />
        {!receipt && step > 0 && <div className="planner-navigation">
          <button className="button button-outline planner-back" type="button" disabled={submitting} onClick={() => changeStep(step - 1)}><ArrowLeft size={16} /> {step === 5 ? 'Back to hotels' : 'Back'}</button>
          <p><Sparkles size={16} aria-hidden="true" /><span>Choose at your own pace. AVELOF will prepare a PDF of your selections to download at the end. You can revise your choices anytime before submitting.</span></p>
        </div>}
        {step !== 1 && (step === 0 ? noticeText : selectionError) && <p className="planner-place-notice" role="alert">{step === 0 ? noticeText : selectionError}{step !== 0 && showDateChange && <> <button type="button" className="planner-date-link" onClick={() => changeStep(0)}>Increase trip days</button></>}</p>}
        {step === 0 && <div className="trip-dates">
          <label>Start date<DateInput min={minDate} value={startDate} onChange={(event) => changeStartDate(event.target.value)} /></label>
          <label className={!startDate ? 'trip-date-disabled' : undefined}>End date<DateInput min={startDate ? addDays(startDate, 1) : addDays(minDate, 1)} max={startDate ? addDays(startDate, 30) : undefined} value={endDate} disabled={!startDate} onChange={(event) => changeEndDate(event.target.value)} /></label>
          <div className="trip-length" aria-live="polite"><strong>{tripDays || '—'}</strong><span>{tripDays ? `${tripDays === 1 ? 'day' : 'days'} · ${nights} ${nights === 1 ? 'night' : 'nights'}` : 'Trip length'}</span></div>
        </div>}
        {step === 0 && <div className="form-grid planner-guests"><NumberStepper label="Adults" name="plannerAdults" min={1} max={100} value={adults} onChange={(value) => changeGuests(value, children)} /><NumberStepper label="Children (5 to 14 years)" name="plannerChildren" min={0} max={99} value={children} onChange={(value) => changeGuests(adults, value)} /><p className="privacy-note">Children below 5 years are complimentary. {validGuests ? `Exact total: ${people} ${people === 1 ? 'person' : 'persons'}.` : 'Enter valid counts for up to 100 people.'}</p></div>}

        {tripDays > 0 && <div className="planner-selection-sections">
        {step === 1 && <fieldset className="planner-destination-picker">
          <legend>Choose your places to visit</legend>
          <p className="planner-place-summary" role="status">{placeIds.length} places selected · {usedPlaceDays - 1} sightseeing days planned · 1 arrival day and 1 departure day reserved. {Math.max(0, nights - usedPlaceDays)} spare days. Gurez requires 3 days and 2 nights.</p>
          {tripDays >= 5 && placeIds.includes('gulmarg') && placeIds.includes('pahalgam') && <fieldset className="planner-valley-route"><legend>Valley route</legend>
            {tripDays === 5 && <label><input type="radio" name={`${sectionId}-valley-route`} checked={valleyRoute === 'comfort'} onChange={() => { setValleyRoute('comfort'); setPlans([]) }} /> Comfort: Gulmarg day trip</label>}
            <label><input type="radio" name={`${sectionId}-valley-route`} checked={valleyRoute === 'gulmarg-pahalgam' || tripDays > 5 && valleyRoute === 'comfort'} onChange={() => { setValleyRoute('gulmarg-pahalgam'); setPlans([]) }} /> Gulmarg to Pahalgam</label>
            <label><input type="radio" name={`${sectionId}-valley-route`} checked={valleyRoute === 'pahalgam-gulmarg'} onChange={() => { setValleyRoute('pahalgam-gulmarg'); setPlans([]) }} /> Pahalgam to Gulmarg</label>
          </fieldset>}
          <p ref={placeNoticeRef} className="planner-place-notice" role="alert" tabIndex={-1} hidden={!selectionError}>{selectionError}{showDateChange && <> <button type="button" className="planner-date-link" onClick={() => changeStep(0)}>Increase trip days</button></>}</p>
          <div className="planner-destination-grid">{plannerStops.map((place) => <article className={`planner-place-card${placeIds.includes(place.id) ? ' is-selected' : ''}`} key={place.id}>
            <DestinationPhotos places={place.includedPlaces} />
            <label><input type="checkbox" checked={placeIds.includes(place.id)} onChange={() => toggleDestination(place.id)} />
              <strong>{place.name}</strong>
              <span>{placeDays(place.id)} {placeDays(place.id) === 1 ? 'day' : 'days · 2 nights'}{isSrinagarExcursion(place.id) ? ' · From Srinagar' : ''}</span>
              <span>Price on enquiry</span>
            </label>
            <Link to={`/destinations?place=${encodeURIComponent(place.name)}`} state={{ tripReturn: { sectionId, returnPath: sectionId === 'package-planner' ? '/tour-packages' : '/' } }} onClick={preservePlanForHotelReturn}>View this place <ArrowRight size={13} /></Link>
          </article>)}</div>
        </fieldset>}
        {step === 3 && <ActivityChoices placeIds={placeIds} selectedIds={activityIds} onChange={setActivityIds} sectionId={sectionId} onViewDetails={preservePlanForHotelReturn} />}
        {step === 2 && <div className="planner-vehicle-section">
          <p className="privacy-note" role="status">{recommendedVehicle ? `Suggested for ${people} people: ${recommendedVehicle.name} (${recommendedVehicle.seats} seats). You can choose a larger vehicle.` : 'No single listed vehicle fits your group. Contact AVELOF to arrange multiple vehicles.'}</p>
          <fieldset className="planner-vehicle-picker"><legend>Choose your vehicle</legend>
            <div className="planner-vehicle-grid">{plannerVehicles.map((vehicle) => {
              const isTraveller = vehicle.category === 'Tempo Traveller'
              const selected = isTraveller ? selectedVehicle.category === 'Tempo Traveller' : selectedVehicle.id === vehicle.id
              const displayed = selected ? selectedVehicle : vehicle
              const suitableTraveller = rentalCars.find((car) => car.category === 'Tempo Traveller' && car.seats >= people)
              const fits = isTraveller ? Boolean(suitableTraveller) : vehicle.seats >= people
              return <div key={vehicle.id} className={`planner-vehicle-choice${selected ? ' is-selected' : ''}`}>
                <label><input type="radio" name={`${sectionId}-vehicle`} checked={selected} disabled={!fits} onChange={() => setVehicleId(isTraveller && suitableTraveller ? suitableTraveller.id : vehicle.id)} />
                  <img src={vehicle.image} alt={vehicle.name} loading="lazy" />
                  <strong>{isTraveller ? 'Tempo Traveller' : vehicle.name}</strong>
                  <OfferPrice price={displayed.price} />
                  <span>₹{displayed.price.toLocaleString('en-IN')} per day</span>
                  <span>{displayed.seats} seats{!fits ? ' · Not enough seats for your group' : ''}</span>
                </label>
                {isTraveller && <label className="planner-vehicle-size">Seats<select aria-label="Traveller seating capacity" value={selectedVehicle.category === 'Tempo Traveller' ? selectedVehicle.id : vehicle.id} onChange={(event) => setVehicleId(event.target.value)}>{rentalCars.filter((car) => car.category === 'Tempo Traveller').map((car) => <option key={car.id} value={car.id} disabled={car.seats < people}>{car.seats}-seater</option>)}</select></label>}
              </div>
            })}</div>
          </fieldset>
          <div className="planner-vehicle-total" role="status"><OfferPrice price={vehicleTotal} /><strong>Vehicle rental estimate: ₹{vehicleTotal.toLocaleString('en-IN')}</strong><span>₹{selectedVehicle.price.toLocaleString('en-IN')} × {tripDays} days · vehicle only, not the full package price</span></div>
          <fieldset className="planner-union-cabs"><legend>Optional union cabs</legend>
            <p className="planner-union-refund-note">{unionCabRefundNote}</p>
            {unionCabOptions.filter((option) => placeIds.includes(option.id)).map((option) => <label className="activity-choice" key={option.id}><input type="checkbox" checked={unionCabIds.includes(option.id)} onChange={(event) => setUnionCabIds(event.target.checked ? [...unionCabIds, option.id] : unionCabIds.filter((id) => id !== option.id))} /><span><strong>{option.label}</strong><small>{option.description}</small></span></label>)}
            {!unionCabOptions.some((option) => placeIds.includes(option.id)) && <p>Select Pahalgam or Gulmarg in Places to request union cabs there.</p>}
          </fieldset>
        </div>}
        </div>}
        {step === 4 && roomOptions.length > 0 && <fieldset className="planner-room-options">
          <legend>Room options for {people} {people === 1 ? 'person' : 'people'}</legend>
          <p className="privacy-note">Choose how your group is accommodated. Every room is filled exactly, and single-person rooms are not offered.</p>
          <div>{roomOptions.map((option) => <button className={`planner-stay-tile${selectedRoomOption?.id === option.id ? ' is-selected' : ''}`} type="button" key={option.id} aria-pressed={selectedRoomOption?.id === option.id} onClick={() => setRoomComboId(option.id)}>{option.label}</button>)}</div>
        </fieldset>}
        {step === 4 && (tripDays > 0 && !capacityError ? <div className="day-plans">
          {dayPlans.map((day, index) => {
            const routeLabel = dayRouteLabel(day, index, dayPlans.length)
            const date = formatDate(addDays(startDate, index))
            const nextDestination = index + 1 < tripDays - 1 ? dayPlans[index + 1].routeTo : undefined
            const options = overnightOptions(day.routeTo, nextDestination, day.origin)
            return <article className="day-plan" key={`${startDate}-${index}`}>
              <div className="day-marker"><span>{String(index + 1).padStart(2, '0')}</span><i /></div>
              <div className="day-plan-fields">
                <div className="day-plan-title"><div><span>DAY {index + 1}</span><h4>{date}</h4></div>{(index === 0 || index === tripDays - 1) && <span className="departure-label">{index === 0 ? 'Arrival day' : 'Departure day'}</span>}</div>
                <p className="planner-assigned-route"><MapPin size={15} /> {routeLabel}</p>
                {day.routeTo === 'gurez' && <p className="planner-assigned-route">Gurez visit: 3 days and 2 nights reserved.</p>}
                {index < tripDays - 1 && <>
                  {options.length > 1 && day.routeTo !== 'gurez' ? <fieldset className="planner-stay-picker overnight-field">
                    <legend><MoonStar size={15} /> Day {index + 1} · Where would you like to stay?</legend>
                    <div className="planner-stay-tiles">
                      {options.map((id) => <button
                        className={`planner-stay-tile${day.stayAt === id ? ' is-selected' : ''}`}
                        type="button"
                        key={id}
                        aria-pressed={day.stayAt === id}
                        onClick={() => updatePlan(index, { routeTo: day.routeTo, stayAt: id, hotelId: undefined })}
                      >Stay in {stopName(id)}</button>)}
                    </div>
                  </fieldset> : <p className="planner-assigned-route"><MoonStar size={15} /> Stay in {stopName(day.stayAt)}</p>}
                  {nextDestination && srinagarExcursions.has(nextDestination) && <p className="day-route-note">Stay in Srinagar tonight: tomorrow's {stopName(nextDestination)} day trip must start from Srinagar, not Gulmarg or Pahalgam.</p>}
                  <div className="planner-field overnight-field">
                    <span>Day {index + 1} · Choose a hotel in {stopName(day.stayAt)} <small className="planner-swipe-hint">Swipe for hotels</small></span>
                    <SwipeRail label={`Day ${index + 1} hotels in ${stopName(day.stayAt)}`} className="planner-hotel-rail">
                      {hotelsAt(day.stayAt, availableHotels).map((hotel) => <article className={`planner-hotel-card${day.hotelId === hotel.id ? ' is-selected' : ''}`} key={hotel.id}>
                        <button
                          className="planner-hotel-tile"
                          type="button"
                          aria-pressed={day.hotelId === hotel.id}
                          onClick={() => { if (day.hotelId !== hotel.id) updatePlan(index, { routeTo: day.routeTo, stayAt: day.stayAt, hotelId: hotel.id }) }}
                        >
                          <span className="planner-hotel-category">{hotelCategoryLabel(hotel.category)}</span>
                          <strong>{hotel.name}</strong>
                          {hotel.exactLocation && <span>{hotelLocationLabel(hotel)}</span>}
                          <RotatingPhotos className="planner-hotel-photo" label={`${hotel.name} hotel photos`} photos={[...new Set([hotel.image, ...hotel.gallery])].map((image) => ({ image, alt: `${hotel.name}, hotel photo` }))} />
                        </button>
                        <HotelRates hotel={hotel} date={addDays(startDate, index)} compact={day.hotelId !== hotel.id} showRooms={day.hotelId === hotel.id} people={people} rooms={day.roomCount} roomType={day.hotelId === hotel.id ? day.roomType : undefined} meals={{ breakfast: day.hotelId === hotel.id && Boolean(day.breakfast), dinner: day.hotelId === hotel.id && Boolean(day.dinner), extraBed: day.hotelId === hotel.id && Boolean(day.extraBed) }} onChange={(breakfast, dinner, _price, roomType, extraBed) => setPlans((current) => {
                          const next = [...current]
                          next[index] = { routeTo: day.routeTo, stayAt: day.stayAt, hotelId: hotel.id, breakfast, dinner, extraBed: Boolean(extraBed), roomType, roomCount: selectedHotelRoom(hotel, day.roomType)?.roomType === roomType ? day.roomCount : undefined }
                          return next
                        })} />
                        <Link
                          className="planner-hotel-view-link"
                          to={`/hotels/${hotel.id}`}
                          state={{ tripReturn: { sectionId, returnPath: sectionId === 'package-planner' ? '/tour-packages' : '/' } }}
                          onClick={preservePlanForHotelReturn}
                        >View hotel <ArrowRight size={13} /></Link>
                      </article>)}
                      <article className={`planner-hotel-card${!day.hotelId ? ' is-selected' : ''}`}>
                        <button
                          className="planner-hotel-tile"
                          type="button"
                          aria-pressed={!day.hotelId}
                          onClick={() => updatePlan(index, { routeTo: day.routeTo, stayAt: day.stayAt, hotelId: undefined })}
                        >
                          <span className="planner-hotel-category">AVELOF PICK</span>
                          <strong>Want another option?</strong>
                          <small>Not sure? We’ll help you find your kind of stay.</small>
                        </button>
                      </article>
                    </SwipeRail>
                  </div>
                </>}
                <p className="day-route-note" aria-live="polite">{routeLabel}{index < tripDays - 1 ? ` · Overnight in ${stopName(day.stayAt)}` : ''}</p>
              </div>
            </article>
          })}
        </div> : <p className="planner-empty">{capacityError ? 'Your itinerary will appear once your selected places fit within your dates.' : 'Choose your start and end dates to build your day-by-day plan.'}</p>)}

        {step === 4 && dayPlans.length > 0 && <div className="planner-trip-estimate" role="status"><strong>Vehicle + priced selected stays: ₹{(Math.round((vehicleTotal + hotelTotal) * 100) / 100).toLocaleString('en-IN')}</strong><span>Vehicle: ₹{vehicleTotal.toLocaleString('en-IN')} · Priced selected stays: {pricedHotelTotal} ({selectedStays.length}/{nights} nights)</span><span>{quoteRequiredStays > 0 ? `${quoteRequiredStays} selected hotel ${quoteRequiredStays === 1 ? 'stay needs' : 'stays need'} a price quote and is not included. ` : ''}{stayOccupancyNote} Requested meals are subject to confirmation. {pendingNights > 0 ? `${pendingNights} unpriced or unselected hotel nights are not included. ` : ''}Optional extras and charges outside the listed rates are excluded. Estimate only; AVELOF will confirm a final quote.</span></div>}
        {step === 5 && (receipt ? <section className="review-ready" role="status"><h3>Thank you for submitting your details.</h3><p>Your enquiry has been saved. This is not a confirmed booking. AVELOF will help refine your selections and arrange a final itinerary with you.</p><p>Booking enquiry ID: <strong>{receipt.reference}</strong></p>{submittedTripPdfData && <DownloadItineraryPdfButton data={submittedTripPdfData} label="Download your trip PDF" />}<a className="text-link" href={enquiryPath(receipt)}>View your bookings <ArrowRight size={16} /></a></section> : <>
          <section className="planner-pdf-prompt" aria-label="Download your itinerary">
            <div><h3>Your trip plan is ready.</h3><p>Download a branded PDF of your selected dates, places, stays, vehicle, activities and estimates before you send your contact details.</p><p className="planner-pdf-assurance"><FileDown size={16} aria-hidden="true" /> This is a planning guide, not your final trip. AVELOF will help refine and arrange your itinerary.</p></div>
            <DownloadItineraryPdfButton data={tripPdfData} label="Download your trip PDF" />
          </section>
          <h3>Contact details</h3><p>Your selected dates, guests, vehicle, hotel rooms, activity and union-cab requests will be included automatically.</p>{selectedActivities && <section className="planner-activity-summary" aria-label="Requested activities"><h4>Requested activities</h4><p>{selectedActivities}</p><small>Subject to confirmation. Activity costs are separate from the estimate.</small></section>}{unionCabRequests && <section className="planner-activity-summary" aria-label="Requested union cabs"><h4>Requested union cabs</h4><p>{unionCabRequests}          </p><small>{unionCabRefundNote}</small></section>}<EnquiryForm kind="package" selectedItem="Custom package" additionalFields={enquiryFields} onSubmittingChange={setSubmitting} onPrepared={(saved) => { setReceipt(saved); requestAnimationFrame(() => { plannerRef.current?.focus(); plannerRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }) }) }} />
        </>)}
        {step < 5 && <div className="planner-footer"><p>Your route is a starting point. Our local team will help check travel times, access and availability.</p>{step < 4 ? <button className="button button-dark" type="button" disabled={!tripDays} onClick={() => changeStep(step + 1)}>Next: {step === 0 ? 'places' : step === 1 ? 'vehicle' : step === 2 ? 'activities' : 'hotels'} <ArrowRight size={16} /></button> : <button className="button button-dark" type="button" disabled={!tripDays} onClick={continueToEnquiry}>Continue with this plan <ArrowRight size={16} /></button>}</div>}
        <CallAssistance />
      </div>
    </div>
  </section>
}