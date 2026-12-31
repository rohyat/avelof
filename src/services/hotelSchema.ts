import { z } from 'zod'
import { heatingOptions, heatingSystemOptions, hotelAmenities, hotelIdPattern, houseboatAreas, houseboatCategories, houseboatLocations, propertyTypes, stayCategories, hotelMealPlans, hotelPhotoCount, hotelRoomTypes, hotelTaxOptions, registrationLocations } from '../data/hotelRegistration.ts'
import { indianPhoneNumber } from './phoneNumbers.ts'
import { partnerStatusAccessCodePattern } from './partnerAccessCode.ts'
import { coordinateFields, coordinatePairError, coordinatesPaired } from './locationSchema.ts'
import { hotelLocationsByRegion, listingRegion, regions } from '../data/regions.ts'

const text = (max: number) => z.string().trim().min(1).max(max)
export const hotelStatusSchema = z.enum(['pending', 'approved', 'rejected'])
export const hotelPriceSchema = z.number().min(0).max(1000000).refine((price) => Math.abs(price * 100 - Math.round(price * 100)) < 0.00001, 'Use at most two decimal places.')
export const hotelBasePriceSchema = hotelPriceSchema.refine((price) => price > 0, 'Price must be greater than zero.')
export const mealPriceSchema = z.number().min(0).max(1000000).refine((price) => Math.abs(price * 100 - Math.round(price * 100)) < 0.00001, 'Use at most two decimal places.')
export const hotelRoomRateSchema = z.object({
  roomType: z.enum(hotelRoomTypes), count: z.number().int().min(1).max(10000).optional(), price: hotelPriceSchema,
}).strict()
export const hotelRoomRatesSchema = z.array(hotelRoomRateSchema).min(1).max(hotelRoomTypes.length)
  .refine((rates) => new Set(rates.map(({ roomType }) => roomType)).size === rates.length, 'Room types must be unique.')
export type HotelRoomRate = z.infer<typeof hotelRoomRateSchema>
export function validHotelRoomRates(details: { roomRates?: HotelRoomRate[]; roomTypes: string[]; totalRooms: number; price: number }) {
  const rates = details.roomRates
  const pricedRates = rates?.filter(({ price }) => price > 0) ?? []
  const minimumPrice = pricedRates.length ? Math.min(...pricedRates.map(({ price }) => price)) : 0
  return !rates || details.price === minimumPrice
    && details.totalRooms === rates.reduce((total, { count }) => total + (count ?? 0), 0)
    && details.roomTypes.length === rates.length
    && rates.every(({ roomType, count }) => details.roomTypes.includes(count === undefined ? roomType : `${roomType} (${count} ${count === 1 ? 'room' : 'rooms'})`))
}
const hotelDetailsObject = z.object({
  name: text(120), propertyType: z.enum(propertyTypes).optional(), location: z.enum(registrationLocations), region: z.enum(regions).optional(), category: z.enum(stayCategories),
  exactLocation: text(120).optional(),
  description: text(1600).min(20), price: hotelPriceSchema, pricesOnRequest: z.boolean().optional(),
  mealPlan: z.enum(hotelMealPlans), taxDetails: z.enum(hotelTaxOptions).optional(),
  gstPercent: z.unknown().optional(), // Accept historical stored metadata without applying it.
  breakfastPrice: mealPriceSchema.optional(), dinnerPrice: mealPriceSchema.optional(), extraBedPrice: mealPriceSchema.optional(),
  heating: z.enum(heatingOptions),
  heatingSystems: z.array(z.enum(heatingSystemOptions)).min(1).max(heatingSystemOptions.length).refine((items) => new Set(items).size === items.length).optional(),
  hotColdAc: z.boolean().optional(),
  amenities: z.array(z.enum(hotelAmenities)).max(hotelAmenities.length).refine((items) => new Set(items).size === items.length),
  highlights: z.array(text(160)).min(1).max(8),
  roomTypes: z.array(text(100)).min(1).max(hotelRoomTypes.length),
  roomRates: hotelRoomRatesSchema.optional(),
  checkIn: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  checkOut: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  totalRooms: z.number().int().min(0).max(10000),
  ...coordinateFields,
}).strict()
type PropertyFields = { propertyType?: string; category: string; location: string; exactLocation?: string }
const houseboat = (stay: PropertyFields) => stay.propertyType === 'Houseboat'
export const categoryMatchesProperty = (stay: PropertyFields) => houseboat(stay) === houseboatCategories.some((category) => category === stay.category)
export const houseboatLocationValid = (stay: PropertyFields) => !houseboat(stay)
  || houseboatLocations.some((location) => location === stay.location) && houseboatAreas.some((area) => area === stay.exactLocation)
const categoryError = { message: 'Choose a category for this property type.', path: ['category'] }
const houseboatLocationError = { message: 'Houseboats must be on Dal Lake, Nigeen Lake or the Jhelum River in Srinagar.', path: ['exactLocation'] }
export const hotelDetailsSchema = hotelDetailsObject.refine(coordinatesPaired, coordinatePairError)
export const hotelSubmissionSchema = hotelDetailsObject.omit({ gstPercent: true }).extend({
  id: z.uuidv4().toLowerCase(), contactName: z.string().trim().max(80).default(''),
  phone: text(30).transform(indianPhoneNumber).refine(Boolean, 'Enter a valid 10-digit Indian phone number.'),
  publicationConsent: z.literal(true), website: z.string().max(200).default(''),
}).strict().refine((hotel) => hotel.price > 0 || Boolean(hotel.roomRates?.length) || hotel.pricesOnRequest === true, { message: 'Choose request pricing or enter a price.', path: ['price'] }).refine((hotel) => !hotel.pricesOnRequest || hotel.price === 0 && !hotel.roomRates?.some((room) => room.price !== 0) && (hotel.breakfastPrice ?? 0) === 0 && (hotel.dinnerPrice ?? 0) === 0 && (hotel.extraBedPrice ?? 0) === 0, { message: 'Request-only prices must not include rates.', path: ['pricesOnRequest'] }).refine(coordinatesPaired, coordinatePairError).refine(categoryMatchesProperty, categoryError).refine(houseboatLocationValid, houseboatLocationError).refine((hotel) => !hotel.heatingSystems || hotel.heatingSystems.some((system) => system === hotel.heating), { message: 'Heating must be one of the selected options.', path: ['heating'] }).refine((hotel) => hotelLocationsByRegion[listingRegion(hotel)].some((place) => place === hotel.location), { message: 'Choose a location in the selected region.', path: ['location'] })
const customerPriceSchema = z.number().min(0).max(1500000).refine((price) => Math.abs(price * 100 - Math.round(price * 100)) < 0.00001, 'Use at most two decimal places.')
const customerRoomRateSchema = hotelRoomRateSchema.extend({ price: customerPriceSchema, originalPrice: customerPriceSchema.optional() })
const customerRoomRatesSchema = z.array(customerRoomRateSchema).min(1).max(hotelRoomTypes.length)
  .refine((rates) => new Set(rates.map(({ roomType }) => roomType)).size === rates.length, 'Room types must be unique.')
const hotelListingFields = {
  id: z.uuidv4().toLowerCase(), hotelId: z.string().regex(hotelIdPattern),
  photos: z.array(z.string().regex(/^\/api\/hotel-images\/[a-f0-9-]{36}\/[0-4]$/)).min(1).max(hotelPhotoCount),
  averageRating: z.number().min(1).max(5).nullable().default(null), reviewCount: z.number().int().min(0).default(0),
}
const publicHotelObject = hotelDetailsObject.omit({ totalRooms: true }).extend({ ...hotelListingFields, price: customerPriceSchema, originalPrice: customerPriceSchema.optional(), discountPercent: z.number().min(0).max(100).optional(), roomRates: customerRoomRatesSchema.optional(), totalRooms: z.number().int().min(0).max(10000).optional(), defaultRoomType: z.enum(hotelRoomTypes).optional(), mealOptionsAvailable: z.boolean().optional(), extraBedAvailable: z.boolean().optional() })
export const publicHotelSchema = publicHotelObject.refine(coordinatesPaired, coordinatePairError)
const privateHotelObject = hotelDetailsObject.extend(hotelListingFields)
export const adminHotelSchema = privateHotelObject.extend({
  contactName: z.string(), phone: z.string(), submittedPrice: hotelPriceSchema,
  status: hotelStatusSchema, version: z.number().int().min(0),
  ownerNote: z.string(), createdAt: z.string(), updatedAt: z.string(),
}).refine(coordinatesPaired, coordinatePairError)
export const hotelStatusResultSchema = privateHotelObject.omit({ photos: true, averageRating: true, reviewCount: true }).extend({
  status: hotelStatusSchema, contactName: z.string(), phone: z.string(), version: z.number().int().min(0),
}).refine(coordinatesPaired, coordinatePairError)
export const hotelReceiptSchema = z.object({
  saved: z.literal(true), id: z.uuidv4(), hotelId: z.string().regex(hotelIdPattern),
  accessCode: z.string().regex(partnerStatusAccessCodePattern), status: hotelStatusSchema,
})
export const hotelModerationObject = z.object({
  hotColdAc: z.boolean().optional(),
  pricesOnRequest: z.boolean().optional(),
  id: z.uuidv4().toLowerCase(), version: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  status: hotelStatusSchema, price: hotelPriceSchema, ownerNote: z.string().trim().max(1000),
  breakfastPrice: mealPriceSchema.optional(), dinnerPrice: mealPriceSchema.optional(), extraBedPrice: mealPriceSchema.optional(),
  roomRates: hotelRoomRatesSchema.optional(),
  ...coordinateFields,
}).strict()
export const hotelModerationSchema = hotelModerationObject.refine(coordinatesPaired, coordinatePairError)
export const hotelLookupSchema = z.object({
  identifier: text(80), accessCode: z.string().trim().toUpperCase().regex(partnerStatusAccessCodePattern),
}).strict()
export const hotelEditAuthSchema = hotelLookupSchema.omit({ identifier: true }).extend({
  version: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
}).strict()
export type HotelSubmission = z.infer<typeof hotelSubmissionSchema>
export type PublicHotel = z.infer<typeof publicHotelSchema>
export type AdminHotel = z.infer<typeof adminHotelSchema>
export type HotelStatus = z.infer<typeof hotelStatusSchema>
