import type { Destination, RentalCar, TourPackage, OwnerProvidedGuestReview } from '../types'
import { vehiclePhotos } from './vehiclePhotos.ts'
import { providedDestinationPhotos as suppliedPhotos } from './previewPhotos.ts'
import { kashmirPhotoGallery } from './kashmirPhotoGallery.ts'

const deluxeServices = ['Daily breakfast and dinner', 'Same private vehicle throughout the trip', 'Private transfers and sightseeing', 'All toll taxes', 'Complimentary one-hour Shikara ride']
const classicServices = [...deluxeServices, 'Centralized heating system', 'Union cabs in Tangmarg and Gulmarg']
const premiumServices = [...deluxeServices, 'Centralized heating system', 'Union cabs in Tangmarg, Pahalgam and Gulmarg']

const packageCatalog: TourPackage[] = [
  {
    id: 'deluxe', kind: 'package', name: 'Comfort', location: 'Srinagar · Gulmarg · Pahalgam',
    image: kashmirPhotoGallery.houseboat.image,
    gallery: [kashmirPhotoGallery.houseboat.image, kashmirPhotoGallery.valleyRiver.image, kashmirPhotoGallery.roomOne.image],
    galleryAlts: [kashmirPhotoGallery.houseboat.alt, kashmirPhotoGallery.valleyRiver.alt, kashmirPhotoGallery.roomOne.alt],
    category: 'Comfort', price: 16400, originalPrice: 21298.70,
    hotelStandard: '2-star hotels',
    tourGuide: 'Dedicated tour guide not included; local driver provided.',
    duration: '4 nights · 5 days', description: 'A five-day Kashmir escape with stays in Srinagar and Pahalgam, plus a Gulmarg day trip.',
    itinerary: [
      { day: 'Day 01', title: 'Arrive in Srinagar', detail: 'Meet your local driver, check in at your Srinagar hotel and enjoy a relaxed first evening.', stayLink: { text: 'check in at your Srinagar hotel', stayIndex: 0 } },
      { day: 'Day 02', title: 'Gulmarg day trip', detail: 'Travel from Srinagar to Gulmarg to explore the meadows, then return to your Srinagar hotel for the night.', stayLink: { text: 'return to your Srinagar hotel for the night', stayIndex: 0 } },
      { day: 'Day 03', title: 'Srinagar to Pahalgam', detail: 'Continue to Pahalgam and check in at a Comfort package hotel for a night beside the valley.', stayLink: { text: 'check in at a Comfort package hotel', stayIndex: 1 } },
      { day: 'Day 04', title: 'Pahalgam to Srinagar', detail: 'Enjoy the Pahalgam scenery before returning to Srinagar for the final night.', stayLink: { text: 'returning to Srinagar for the final night', stayIndex: 0 } },
      { day: 'Day 05', title: 'Departure', detail: 'Transfer to Srinagar airport for your onward journey.' },
    ],
    stay: 'Three nights in Srinagar and one night in Pahalgam. No overnight stay in Gulmarg.',
    stays: [
      { location: 'Srinagar', nights: 3, hotel: 'Stay at a Comfort hotel' },
      { location: 'Pahalgam', nights: 1, hotel: 'Stay at a Comfort hotel' },
    ],
    transport: 'Private air-conditioned vehicle with a local driver throughout.',
    experiences: ['Srinagar city and lake time', 'Gulmarg day trip', 'Pahalgam valley visit'],
    inclusions: ['4 nights accommodation', ...deluxeServices],
    exclusions: ['Gondola tickets', 'Optional activities', 'Union cabs', 'Flights and travel insurance', 'Lunches'],
  },
  {
    id: 'premium', kind: 'package', name: 'Premium', location: 'Srinagar · Sonamarg · Gulmarg · Pahalgam',
    image: suppliedPhotos.sonamarg,
    gallery: [suppliedPhotos.sonamarg, kashmirPhotoGallery.snowLodge.image, kashmirPhotoGallery.roomTwo.image],
    galleryAlts: [kashmirPhotoGallery.snowyPeaks.alt, kashmirPhotoGallery.snowLodge.alt, kashmirPhotoGallery.roomTwo.alt],
    badge: 'Most selling package',
    category: 'Premium', price: 22500, originalPrice: 29220.78,
    hotelStandard: '3-star hotels',
    tourGuide: 'Dedicated tour guide not included; local driver provided.',
    duration: '5 nights · 6 days', description: 'A six-day Kashmir escape with a Sonamarg day trip and stays in Srinagar, Gulmarg and Pahalgam, returning to Srinagar for the final night.',
    itinerary: [
      { day: 'Day 01', title: 'Arrive in Srinagar', detail: 'Check in at your Srinagar hotel and settle into the city.', stayLink: { text: 'Check in at your Srinagar hotel', stayIndex: 0 } },
      { day: 'Day 02', title: 'Sonamarg day trip', detail: 'Travel from Srinagar to Sonamarg for alpine valley scenery, then return to Srinagar for the night.', stayLink: { text: 'return to Srinagar for the night', stayIndex: 0 } },
      { day: 'Day 03', title: 'Srinagar to Gulmarg', detail: 'Head to Gulmarg and stay at a hotel.', stayLink: { text: 'stay at a hotel', stayIndex: 1 } },
      { day: 'Day 04', title: 'Gulmarg to Pahalgam', detail: 'Travel through the valley and check in at a Pahalgam hotel.', stayLink: { text: 'check in at a Pahalgam hotel', stayIndex: 2 } },
      { day: 'Day 05', title: 'Pahalgam to Srinagar', detail: 'Enjoy the Pahalgam scenery before returning to Srinagar by evening for the final night.', stayLink: { text: 'returning to Srinagar by evening for the final night', stayIndex: 0 } },
      { day: 'Day 06', title: 'Departure', detail: 'Transfer from your Srinagar hotel to Srinagar airport for your onward journey.' },
    ],
    stay: 'Three nights in Srinagar (the first two and the final night), one night in Gulmarg and one night in Pahalgam. Sonamarg is a day trip from Srinagar.',
    stays: [
      { location: 'Srinagar', nights: 3, hotel: 'Stay at a Premium hotel' },
      { location: 'Gulmarg', nights: 1, hotel: 'Stay at a Premium hotel' },
      { location: 'Pahalgam', nights: 1, hotel: 'Stay at a Premium hotel' },
    ],
    transport: 'Private air-conditioned vehicle with a local driver throughout.',
    experiences: ['Srinagar city and lake time', 'Sonamarg day trip', 'Gulmarg mountain stay', 'Pahalgam valley visit'],
    inclusions: ['5 nights accommodation', ...premiumServices],
    exclusions: ['Gondola tickets', 'Optional activities', 'Flights and travel insurance', 'Lunches'],
  },
  {
    id: 'luxury', kind: 'package', name: 'Luxury', location: 'Srinagar · Doodhpathri · Sonamarg · Gulmarg · Pahalgam',
    image: kashmirPhotoGallery.snowLodge.image,
    gallery: [kashmirPhotoGallery.snowLodge.image, suppliedPhotos.doodhpathri, kashmirPhotoGallery.houseboat.image],
    galleryAlts: [kashmirPhotoGallery.snowLodge.alt, kashmirPhotoGallery.meadow.alt, kashmirPhotoGallery.houseboat.alt],
    category: 'Luxury', price: 42500, originalPrice: 55194.81,
    hotelStandard: '4-star Classic, 4-star Premium and Luxury 5-star hotels, plus a final luxury houseboat night',
    tourGuide: 'Dedicated tour guide throughout the trip, separate from the driver.',
    duration: '7 nights · 8 days', description: 'An eight-day Kashmir escape with a Doodhpathri day trip, overnight visits to Sonamarg, Gulmarg and Pahalgam, luxury hotel stays and a final night on a luxury houseboat in Srinagar.',
    itinerary: [
      { day: 'Day 01', title: 'Arrive in Srinagar', detail: 'Meet your driver on arrival and enjoy an easy first evening in Srinagar. Stay at a luxury hotel.', stayLink: { text: 'Stay at a luxury hotel', stayIndex: 0 } },
      { day: 'Day 02', title: 'Doodhpathri day trip', detail: 'Travel from Srinagar to Doodhpathri for meadow and forest scenery, then return to Srinagar. Stay at a luxury hotel.', stayLink: { text: 'Stay at a luxury hotel', stayIndex: 0 } },
      { day: 'Day 03', title: 'Srinagar to Sonamarg', detail: 'Travel to Sonamarg and enjoy the alpine valley at a relaxed pace. Stay at a luxury hotel.', stayLink: { text: 'Stay at a luxury hotel', stayIndex: 1 } },
      { day: 'Day 04', title: 'Sonamarg to Srinagar', detail: 'Return from Sonamarg to Srinagar and settle in for the evening. Stay at a luxury hotel.', stayLink: { text: 'Stay at a luxury hotel', stayIndex: 0 } },
      { day: 'Day 05', title: 'Srinagar to Gulmarg', detail: 'Head to Gulmarg for mountain scenery and the included Gondola ride, subject to weather and official operation. Stay at a luxury hotel.', stayLink: { text: 'Stay at a luxury hotel', stayIndex: 2 } },
      { day: 'Day 06', title: 'Gulmarg to Pahalgam', detail: 'Continue from Gulmarg to Pahalgam and explore the valley. Stay at a luxury hotel.', stayLink: { text: 'Stay at a luxury hotel', stayIndex: 3 } },
      { day: 'Day 07', title: 'Pahalgam to Srinagar', detail: 'Enjoy the Pahalgam scenery before returning to Srinagar for your final night. Stay on a luxury houseboat.', stayLink: { text: 'Stay on a luxury houseboat', stayIndex: 4 } },
      { day: 'Day 08', title: 'Departure', detail: 'Transfer from your Srinagar houseboat to Srinagar airport for your onward journey.' },
    ],
    stay: 'Three luxury hotel nights in Srinagar (nights 1, 2 and 4), one luxury hotel night each in Sonamarg, Gulmarg and Pahalgam, and a final luxury houseboat night in Srinagar (night 7).',
    stays: [
      { location: 'Srinagar', nights: 3, hotel: 'Stay at a luxury hotel' },
      { location: 'Sonamarg', nights: 1, hotel: 'Stay at a luxury hotel' },
      { location: 'Gulmarg', nights: 1, hotel: 'Stay at a luxury hotel' },
      { location: 'Pahalgam', nights: 1, hotel: 'Stay at a luxury hotel' },
      { location: 'Srinagar', nights: 1, hotel: 'Stay on a luxury houseboat (final night)', propertyType: 'Houseboat' },
    ],
    transport: 'Private air-conditioned vehicle with a local driver throughout.',
    experiences: ['Srinagar city and lake time', 'Doodhpathri day trip', 'Sonamarg overnight stay', 'Gulmarg mountain stay and Gondola ride', 'Pahalgam valley visit', 'Final night on a luxury houseboat in Srinagar'],
    inclusions: ['6 nights in luxury hotels and 1 night on a luxury houseboat', ...premiumServices, 'Gulmarg Gondola tickets', 'Dedicated tour guide throughout the trip, separate from the driver', 'Local trip assistance'],
    exclusions: ['Flights and travel insurance', 'Optional activities other than the included Gondola ride', 'Lunches'],
  },
]

const [currentComfortPackage, currentPremiumPackage, luxuryPackage] = packageCatalog
const { badge: currentPremiumBadge, ...premiumBase } = currentPremiumPackage
const comfortPackage: TourPackage = {
  ...currentComfortPackage,
  image: currentPremiumPackage.image,
  gallery: [currentPremiumPackage.image, ...currentComfortPackage.gallery.slice(1)],
  galleryAlts: [kashmirPhotoGallery.snowyPeaks.alt, ...currentComfortPackage.galleryAlts!.slice(1)],
}
const classicPackage: TourPackage = {
  ...premiumBase,
  id: 'classic',
  name: 'Classic',
  category: 'Classic',
  image: suppliedPhotos.pahalgam,
  gallery: [suppliedPhotos.pahalgam, ...premiumBase.gallery.slice(1)],
  galleryAlts: [kashmirPhotoGallery.valleyRiver.alt, ...premiumBase.galleryAlts!.slice(1)],
  hotelStandard: '3-star hotels',
  inclusions: ['5 nights accommodation', ...classicServices],
  exclusions: ['Pahalgam union cab for Aru Valley, Betaab Valley and Chandanwari', 'Gondola tickets', 'Optional activities', 'Flights and travel insurance', 'Lunches'],
  stays: currentPremiumPackage.stays.map((stay) => ({ ...stay, hotel: 'Stay at a Classic hotel' })),
}
const premiumPackage: TourPackage = {
  ...premiumBase,
  badge: currentPremiumBadge,
  image: currentComfortPackage.image,
  gallery: [currentComfortPackage.image, ...premiumBase.gallery.slice(1)],
  galleryAlts: [kashmirPhotoGallery.houseboat.alt, ...premiumBase.galleryAlts!.slice(1)],
  price: 32000,
  originalPrice: 41558.44,
  hotelStandard: 'Premium 3-star hotels',
  stays: currentPremiumPackage.stays.map((stay) => ({ ...stay, hotel: 'Stay at a Premium hotel' })),
}

export const tourPackages: TourPackage[] = [comfortPackage, classicPackage, premiumPackage, luxuryPackage]

export const rentalCars: RentalCar[] = [
  { id: 'swift-dzire', name: 'Comfort Sedan', category: 'Sedan', seats: 4, price: 2000 },
  { id: 'ertiga', name: 'Maruti Suzuki Ertiga', category: 'MPV', seats: 6, price: 2500 },
  { id: 'innova', name: 'Toyota Innova', category: 'MPV', seats: 6, price: 3500 },
  { id: 'innova-crysta', name: 'Toyota Innova Crysta', category: 'Premium MPV', seats: 6, price: 3500 },
  { id: 'tempo-traveller', name: 'Tempo Traveller 12-seater', category: 'Tempo Traveller', seats: 12, price: 3800 },
  { id: 'tempo-traveller-14', name: 'Tempo Traveller 14-seater', category: 'Tempo Traveller', seats: 14, price: 4000 },
  { id: 'tempo-traveller-20', name: 'Tempo Traveller 20-seater', category: 'Tempo Traveller', seats: 20, price: 5000 },
  { id: 'urbania', name: 'Force Urbania', category: 'Urbania', seats: 16, price: 6000 },
  { id: 'bus-26', name: 'Bus 26-seater', category: 'Bus', seats: 26, price: 6500 },
].map((vehicle) => {
  const photo = vehicle.category === 'Tempo Traveller' ? vehiclePhotos.traveller : vehiclePhotos[vehicle.id as keyof typeof vehiclePhotos]
  return {
    ...vehicle,
    kind: 'car',
    location: 'Srinagar',
    priceOnEnquiry: false,
    image: photo.image,
    gallery: [photo.image],
    photoCredit: 'author' in photo ? photo : undefined,
    description: `${vehicle.name} for Kashmir transfers, sightseeing and group travel. Contact AVELOF for a fare based on your route and dates.`,
    luggage: 'Confirm luggage capacity with AVELOF',
    ac: true,
    tripTypes: ['Airport transfer', 'Local sightseeing', 'Multi-day tour'],
    conditions: ['Prices will be confirmed on enquiry.', 'Passenger capacity and air conditioning depend on the allocated vehicle.', 'Photos show reference models, not the allocated vehicle. Tempo Travellers are manufactured by Force Motors.'],
  }
})

export const ownerGuestReviewMonths: Record<string, string> = {
  'guest-rating-1': '2025-01', 'guest-rating-2': '2025-01',
  'guest-rating-3': '2025-03', 'guest-rating-4': '2025-03', 'guest-rating-5': '2025-03', 'guest-rating-6': '2025-03',
  'guest-rating-7': '2025-06', 'guest-rating-8': '2025-06',
  'guest-rating-9': '2025-12', 'guest-rating-10': '2025-12',
}

export const ownerProvidedGuestReviews: OwnerProvidedGuestReview[] = [
  { id: 'guest-rating-1', name: 'Amit Sharma', rating: 5, packageName: 'Premium', bookingId: 'PREN0100', reviewTitle: 'Amazing Kashmir Experience', reviewText: 'Had an amazing trip to Kashmir! The hotel stay was very comfortable, the cab service was excellent, and the driver was friendly and helpful. The beautiful scenery made the entire journey unforgettable.' },
  { id: 'guest-rating-2', name: 'Rohit Singh', rating: 5, packageName: 'Premium', bookingId: 'PREN0200', reviewTitle: 'Wonderful Hospitality', reviewText: 'We had a wonderful experience exploring Kashmir. Everything, from hotel arrangements to transportation, was perfectly managed. Really appreciated the hospitality and professional service throughout the trip.' },
  { id: 'guest-rating-3', name: 'Vikram Yadov', rating: 5, packageName: 'Premium', bookingId: 'PREN0300', reviewTitle: 'Beautiful Memories in Gulmarg', reviewText: 'Our Gulmarg visit was absolutely beautiful! The snow-covered mountains and breathtaking views were incredible. The cab was comfortable, and the hotel arrangements were excellent.' },
  { id: 'guest-rating-4', name: 'Priya Gupta', rating: 5, packageName: 'Luxury', bookingId: 'LUX1001', reviewTitle: 'Highly Recommended Travel Service', reviewText: 'One of the best travel experiences we have had. The hotels were clean and comfortable, sightseeing was well planned, and our driver made every journey smooth and enjoyable. Highly recommended!' },
  { id: 'guest-rating-5', name: 'Anjali Verma', rating: 5, packageName: 'Luxury', bookingId: 'LUX1002', reviewTitle: 'Unforgettable Pahalgam Trip', reviewText: 'Pahalgam was the highlight of our Kashmir holiday. The scenic valleys, rivers, and peaceful surroundings were amazing. Special thanks for arranging such a comfortable stay and reliable cab service.' },
  { id: 'guest-rating-6', name: 'Arjun Reddy', rating: 5, packageName: 'Premium', bookingId: 'PREN0400', reviewTitle: 'Excellent Hotel and Cab Service', reviewText: 'Really happy with the overall arrangements. The hotel staff were welcoming, the rooms were good, and the cab service was always on time. We enjoyed every moment of our Kashmir vacation.' },
  { id: 'guest-rating-7', name: 'Meera Iyer', rating: 5, packageName: 'Deluxe', bookingId: 'DEL1001', reviewTitle: 'A Perfect Family Vacation', reviewText: 'We travelled with our family and had a fantastic experience. Everything was well organised, from airport pickup to hotel stays and local sightseeing. Kashmir is truly paradise on earth!' },
  { id: 'guest-rating-8', name: 'Kiran Nair', rating: 5, packageName: 'Premium', bookingId: 'PREN0500', reviewTitle: 'Dal Lake and Srinagar Memories', reviewText: 'Our Srinagar experience was fantastic! Dal Lake, the gardens, and the beautiful mountain views made our trip special. The accommodation and transportation arrangements were equally impressive.' },
  { id: 'guest-rating-9', name: 'Sanjana Rao', rating: 5, packageName: 'Deluxe', bookingId: 'DEL1002', reviewTitle: 'Smooth and Hassle-Free Journey', reviewText: 'Everything was managed professionally, and we didn\'t have to worry about anything during our trip. Comfortable vehicles, good hotels, friendly drivers, and beautiful sightseeing locations made it a memorable holiday.' },
  { id: 'guest-rating-10', name: 'Vishnu Menon', rating: 5, packageName: 'Deluxe', bookingId: 'DEL1003', reviewTitle: 'Best Kashmir Holiday Experience', reviewText: 'Kashmir exceeded all our expectations! From the breathtaking landscapes to the comfortable hotel stays and excellent cab service, everything was wonderful. We would definitely love to visit again!' },
]

export const destinations: Destination[] = [
  {
    id: 'srinagar', name: 'Srinagar', aliases: [], image: kashmirPhotoGallery.houseboat.image,
    additionalPhotos: [{ image: kashmirPhotoGallery.autumnGarden.image, alt: kashmirPhotoGallery.autumnGarden.alt }, { image: kashmirPhotoGallery.roomOne.image, alt: kashmirPhotoGallery.roomOne.alt }], count: 'Lake & heritage',
    distance: '0 km (city base)', travelTime: '15-60 min within the city', maxDriveHours: 1,
    detail: 'Lake mornings, Mughal gardens and old-city lanes make Srinagar a relaxed starting point for the valley.',
    suggestedVisit: '1-2 days', season: 'Year-round; gardens at their best in spring and summer',
    accessNote: 'City travel depends on traffic and the location of your stay. The tulip garden opens only for a short spring season.',
    attractions: [{ name: 'Dal Lake', detail: 'Shikara rides and lake-side walks; boat charges are separate.' }, { name: 'Mughal gardens', detail: 'Nishat Bagh, Shalimar Bagh and Chashme Shahi.' }, { name: 'Pari Mahal', detail: 'Terraced gardens with views over the lake.' }, { name: 'Old city & Hazratbal', detail: 'Heritage lanes and the lake-side shrine; respect local dress and visiting rules.' }, { name: 'Tulip Garden', detail: 'A seasonal spring visit, subject to official opening dates.' }],
  },
  {
    id: 'gulmarg', name: 'Gulmarg', aliases: [], image: suppliedPhotos.gulmarg, photoIsUserProvided: true,
    additionalPhotos: [
      { image: kashmirPhotoGallery.meadow.image, alt: kashmirPhotoGallery.meadow.alt },
      { image: kashmirPhotoGallery.snowyVillage.image, alt: kashmirPhotoGallery.snowyVillage.alt },
      { image: kashmirPhotoGallery.snowLodge.image, alt: kashmirPhotoGallery.snowLodge.alt },
    ], count: 'Mountain escape',
    distance: '50-55 km', travelTime: '1.5-2.5 hours', maxDriveHours: 2.5,
    detail: 'Wide meadows and high mountain scenery, with snow activities in winter and walking trails in warmer months.',
    suggestedVisit: 'Full day or 1-2 nights', season: 'Spring-autumn for meadows; winter for snow',
    accessNote: 'Gondola tickets require separate booking and operations depend on weather. Snow can require local transfers or chains; high-altitude activities need extra care.',
    attractions: [{ name: 'Gulmarg Gondola', detail: 'A cable-car journey with separately booked tickets and weather-dependent operations.' }, { name: 'Gulmarg meadow', detail: 'Gentle walks around the meadow and golf-course area.' }, { name: 'Drung Waterfall', detail: 'A nearby stop via Tangmarg; winter paths can be icy.' }, { name: 'Kongdori', detail: 'Mountain scenery at the first Gondola phase, subject to tickets and operation.' }, { name: 'Apharwat views', detail: 'Higher-altitude scenery reached by the second Gondola phase when permitted; check weather and suitability.' }],
  },
  {
    id: 'pahalgam', name: 'Pahalgam', aliases: [], image: suppliedPhotos.pahalgam, photoIsUserProvided: true,
    additionalPhotos: [{ image: kashmirPhotoGallery.valleyRiver.image, alt: kashmirPhotoGallery.valleyRiver.alt }], count: 'River country',
    distance: '90-100 km', travelTime: '2.5-3.5 hours', maxDriveHours: 3.5,
    detail: 'Pine-fringed paths and the Lidder River reward a slower stay, with several valleys to explore from town.',
    suggestedVisit: '1-2 nights; a day trip is possible but long', season: 'Spring-autumn; winter access depends on snow',
    accessNote: 'Aru, Betaab Valley and Chandanwari add travel beyond Pahalgam. Local taxi rules and separate entry charges may apply.',
    attractions: [{ name: 'Aru Valley', detail: 'Mountain village and meadow scenery beyond the town.' }, { name: 'Betaab Valley', detail: 'River-side scenery with a separate entry fee.' }, { name: 'Chandanwari', detail: 'A higher valley road, subject to seasonal access.' }, { name: 'Baisaran', detail: 'A walking or pony excursion; not a standard car stop.' }, { name: 'Lidder River', detail: 'Riverside walks around Pahalgam.' }],
  },
  {
    id: 'sonamarg', name: 'Sonamarg', aliases: ['Sonmarg'], image: suppliedPhotos.sonamarg, photoIsUserProvided: true,
    additionalPhotos: [{ image: kashmirPhotoGallery.snowyVillage.image, alt: kashmirPhotoGallery.snowyVillage.alt }], count: 'Alpine day out',
    distance: '80-85 km', travelTime: '2-3 hours', maxDriveHours: 3,
    detail: 'An alpine valley beside the Sind River, with meadow views and access to higher mountain excursions.',
    suggestedVisit: 'Full day or 1 night', season: 'Late spring-autumn; winter operations vary',
    accessNote: 'Check road and activity access before departure. Thajiwas excursions and any onward Zoji La trip require separate time and arrangements.',
    attractions: [{ name: 'Thajiwas area', detail: 'Walking or pony excursions towards glacier scenery, depending on conditions.' }, { name: 'Sind River', detail: 'Scenic stops along the valley; avoid entering fast-flowing water.' }, { name: 'Sonamarg meadow', detail: 'Open views and short walks near the town.' }, { name: 'Zoji La', detail: 'An optional onward mountain-pass excursion, not included in the Srinagar estimate; seasonal restrictions apply.' }, { name: 'Alpine trekking country', detail: 'Sonamarg is a starting area for longer alpine routes, including Great Lakes itineraries. These require separate days, guides and access checks.' }],
  },
  {
    id: 'doodhpathri', name: 'Doodhpathri', aliases: ['Dudhpatri', 'Doodhpatri'], image: suppliedPhotos.doodhpathri, photoIsUserProvided: true, count: 'Quiet meadow',
    distance: '40-45 km', travelTime: '1.5-2 hours', maxDriveHours: 2,
    detail: 'Rolling grassland and forested slopes, well suited to an unhurried picnic and short meadow walks.',
    suggestedVisit: 'Half to full day', season: 'Late spring-autumn',
    accessNote: 'Snow can restrict the upper road. River paths are uneven, and facilities are limited away from the main meadow.',
    attractions: [{ name: 'Doodhpathri meadow', detail: 'Open grassland for gentle walks and a picnic.' }, { name: 'Shaliganga River', detail: 'A walk down to river scenery; wear shoes with grip.' }, { name: 'Tangnar', detail: 'Forest and meadow stops on the approach road.' }, { name: 'Forested slopes', detail: 'Enjoy the wooded edges of the meadow from accessible paths, without venturing onto unfamiliar trails.' }, { name: 'Valley viewpoints', detail: 'Pause for rolling meadow and mountain views where roadside stopping is safe and permitted.' }],
  },
  {
    id: 'yusmarg', name: 'Yusmarg', aliases: ['USMRG', 'Yousmarg', 'Yusmarg'], image: suppliedPhotos.yusmarg, photoIsUserProvided: true, count: 'Meadow & forest',
    distance: '45-50 km', travelTime: '1.5-2.5 hours', maxDriveHours: 2.5,
    detail: 'A quieter meadow escape with forest walks and longer trails for guests who want time outdoors.',
    suggestedVisit: 'Full day', season: 'Late spring-autumn',
    accessNote: 'Doodh Ganga and Nilnag are walking excursions, not drive-up stops. Check trail conditions and allow time to return before dark.',
    attractions: [{ name: 'Yusmarg meadow', detail: 'Easy meadow walks beside the surrounding forest.' }, { name: 'Doodh Ganga', detail: 'A forest walk to the river; route and duration depend on conditions.' }, { name: 'Nilnag Lake', detail: 'A longer guided walking excursion, arranged separately.' }, { name: 'Charar-e-Sharief', detail: 'A shrine town that can be considered on the approach route.' }, { name: 'Forest-edge scenery', detail: 'Spend unhurried time along the meadow and forest boundary; check paths locally before longer walks.' }],
  },
  {
    id: 'peer-ki-gali', name: 'Peer Ki Gali', aliases: ['Peer Ki Gai', 'Pir Ki Gali', 'Peer Ki Gali'], image: kashmirPhotoGallery.snowyPeaks.image, count: 'High mountain pass',
    distance: '140-150 km via Shopian', travelTime: '4-5 hours', maxDriveHours: 5,
    detail: 'A high pass on the Mughal Road, with dramatic mountain scenery and a journey that deserves a full day of its own.',
    suggestedVisit: 'Long full day; consider a tailored overnight route', season: 'Usually late spring-autumn when the Mughal Road is open',
    accessNote: 'The pass is often closed by snow and may have traffic restrictions. Confirm opening and weather with the team before planning; avoid a rushed late return.',
    attractions: [{ name: 'Peer Ki Gali pass & shrine', detail: 'Mountain views and a shrine at the pass.' }, { name: 'Mughal Road viewpoints', detail: 'Scenic stops on the approach, where parking is safe.' }, { name: 'Dubjan', detail: 'Forest and river scenery along the Shopian approach.' }],
  },
  {
    id: 'aharbal', name: 'Aharbal Waterfall', aliases: ['Herbal Waterfall', 'Aharbal', 'Aherbal'], image: kashmirPhotoGallery.waterfall.image,
    count: 'Waterfall & forest',
    distance: '70-75 km', travelTime: '2-3 hours', maxDriveHours: 3,
    detail: 'A striking waterfall on the Veshu River, surrounded by wooded scenery in the southern valley.',
    suggestedVisit: 'Full day', season: 'Spring-autumn; winter access varies',
    accessNote: 'Viewpoints involve steps and uneven paths. Stay behind barriers; slippery rocks and strong currents make river access unsafe.',
    attractions: [{ name: 'Aharbal Waterfall viewpoints', detail: 'Marked viewpoints around the waterfall gorge.' }, { name: 'Veshu River scenery', detail: 'Forest-side walks on designated paths.' }, { name: 'Kungwattan meadow', detail: 'A separate trekking excursion requiring more time and a guide.' }],
  },
  {
    id: 'gurez', name: 'Gurez Valley', aliases: ['Dawar'], image: suppliedPhotos.gurez, photoIsUserProvided: true, count: 'Farther afield',
    distance: '125-140 km', travelTime: '5-7 hours', maxDriveHours: 7,
    detail: 'A remote valley beyond Razdan Pass, known for the Kishanganga River and mountain village life.',
    suggestedVisit: '2-3 nights; not a casual day trip', season: 'Usually late spring-autumn, subject to pass opening',
    accessNote: 'Razdan Pass closes in winter. Check road status, identification or permit requirements and accommodation ahead; mobile coverage can be limited.',
    attractions: [{ name: 'Habba Khatoon peak', detail: 'Distinctive mountain views near Dawar.' }, { name: 'Kishanganga River', detail: 'Valley scenery and village-side walks.' }, { name: 'Razdan Pass', detail: 'A seasonal viewpoint on the approach.' }, { name: 'Tulail Valley', detail: 'An additional onward excursion with extra travel and access checks.' }, { name: 'Dawar village', detail: 'A base for exploring the valley at a slower pace; respect residents and ask before photographing people.' }],
  },
  {
    id: 'manasbal', name: 'Manasbal Lake', aliases: ['Manasbal', 'Safapora'], image: kashmirPhotoGallery.houseboat.image, count: 'Lake day out',
    distance: '30-35 km', travelTime: '1-1.5 hours', maxDriveHours: 1.5,
    detail: 'A quieter lake north of Srinagar, with garden views and relaxed time by the water.',
    suggestedVisit: 'Half day', season: 'Spring-autumn',
    accessNote: 'Boat availability and charges vary. Wular is a separate onward drive, not included in this travel estimate.',
    attractions: [{ name: 'Manasbal lakefront', detail: 'Water views and relaxed time beside the lake.' }, { name: 'Jharokha Bagh', detail: 'A historic garden beside the lake.' }, { name: 'Seasonal lake vegetation', detail: 'Look for seasonal aquatic plants from permitted lakefront areas; flowering varies through the year.' }, { name: 'Lakeside birdlife', detail: 'Observe birds quietly from the shore without feeding or disturbing them; sightings vary.' }, { name: 'Lake views from the water', detail: 'Ask locally about permitted boat rides, life jackets and separate charges. Operation is not guaranteed.' }],
  },
  {
    id: 'wular', name: 'Wular Lake', aliases: ['Wullar', 'Bandipora'], image: '/images/destinations/srinagar-preview.webp', count: 'Wetland & birdlife',
    distance: '55-65 km to the Bandipora side', travelTime: '1.5-2.5 hours', maxDriveHours: 2.5,
    detail: 'Broad wetland landscapes and birdlife, with views that vary with season and water level.',
    suggestedVisit: 'Half to full day', season: 'Spring-autumn; birdlife varies by season',
    accessNote: 'Wular has several approach points. The distance here is for the Bandipora side; confirm the chosen viewpoint and local access.',
    attractions: [{ name: 'Wular lake viewpoints', detail: 'Wide lake views from accessible designated stops.' }, { name: 'Watlab', detail: 'An alternative lake-view area with a separate approach route.' }, { name: 'Wetland birdlife', detail: 'Look for birds from permitted viewing areas; species and sightings change with the season.' }, { name: 'Bandipora-side scenery', detail: 'Explore the chosen lake approach at a relaxed pace, confirming safe stopping points with your driver.' }, { name: 'Changing water landscapes', detail: 'Seasonal water levels reshape the lake scenery. Stay on established paths rather than entering wetland edges.' }],
  },
  {
    id: 'dachigam', name: 'Dachigam National Park', aliases: ['Dachigam', 'Harwan'], image: kashmirPhotoGallery.autumnGarden.image, count: 'Wildlife & woodland',
    distance: '20-25 km to the entrance', travelTime: '45-90 min', maxDriveHours: 1.5,
    detail: 'Protected woodland near Srinagar, home to the endangered Hangul deer and rich Himalayan habitat.',
    suggestedVisit: 'Half day, subject to permission', season: 'Seasonal visitor access; confirm in advance',
    accessNote: 'Entry requires advance permission or booking with the relevant authorities. Wildlife sightings are not guaranteed; deeper park access is restricted.',
    attractions: [{ name: 'Lower Dachigam', detail: 'Permitted nature walks or visits as arranged by park authorities.' }, { name: 'Harwan Garden', detail: 'A nearby garden stop outside the national park.' }, { name: 'Himalayan woodland', detail: 'Appreciate forest habitat on authorised visitor routes; deeper park areas are restricted.' }, { name: 'Hangul habitat', detail: 'The park protects the endangered Kashmir stag. A visit is not a promise of a sighting.' }, { name: 'Forest birdlife', detail: 'Observe quietly within permitted areas and follow your authorised guide or park staff instructions.' }],
  },
  {
    id: 'kokernag', name: 'Kokernag, Achabal & Verinag', aliases: ['Kokernag', 'Koker Nag', 'Kokernag & Achal', 'Achabal', 'Achal', 'Verinag', 'Vernag'], image: suppliedPhotos.pahalgam, photoIsUserProvided: true, count: 'Southern Kashmir loop',
    distance: '76 km to Kokernag; route continues via Achabal and Verinag', travelTime: '2-2.5 hours to Kokernag; allow extra time for the loop', maxDriveHours: 5,
    detail: 'A full-day southern Kashmir excursion linking Kokernag spring and gardens, Achabal Mughal Garden, and Verinag Spring and Garden. Stop order depends on road conditions and available time.',
    suggestedVisit: 'Full day for all three stops', season: 'Spring-autumn; winter access depends on snow',
    accessNote: 'These are separate locations. Confirm the route order, total driving time and seasonal access before finalizing the day.',
    attractions: [{ name: 'Kokernag Spring and Garden', detail: 'Visit the spring, stream and landscaped garden.' }, { name: 'Achabal Mughal Garden', detail: 'Explore the historic garden and its water channels.' }, { name: 'Verinag Spring and Garden', detail: 'See the spring and the garden complex built around it.' }, { name: 'Southern valley scenery', detail: 'Enjoy the rural and mountain scenery between the three locations.' }, { name: 'Garden walks', detail: 'Allow time to walk each site at a comfortable pace.' }],
  },
]
