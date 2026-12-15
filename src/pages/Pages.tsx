import BackButton from '../components/BackButton'
import { useEffect, useRef, useState } from 'react'
import type { MouseEvent } from 'react'
import { ArrowLeft, ArrowRight, ArrowUpRight, BedDouble, CalendarDays, CarFront, Check, CircleCheck, CircleMinus, ClipboardList, Compass, Mail, MapPin, MountainSnow, Package, Phone, PlaneLanding, PlaneTakeoff, Plus, Route, Sailboat, Scissors, ShieldCheck, ShoppingBag, Sparkles, Timer, Trees, UserRound, Users } from 'lucide-react'
import { Link, useLocation, useNavigate, useOutletContext, useParams, useSearchParams } from 'react-router-dom'
import { business } from '../config'
import { rentalCars } from '../data/catalog'
import { hotelCategoryLabel, hotelLocationLabel, hotelPriceRanges, hotelRoomOccupancy, hotelRoomTypeName, propertyTypeOf, propertyTypes, roomDetailsOnRequest } from '../data/hotelRegistration'
import { providedDestinationPhotos } from '../data/previewPhotos'
import TripPlanner from '../components/TripPlanner'
import OfferPrice from '../components/OfferPrice'
import HotelRates from '../components/HotelRates'
import HotelCompareLink from '../components/HotelCompareLink'
import RegularPrice from '../components/RegularPrice'
import { hotelPackagePriceInclusions } from '../services/pricing'
import { usePricing, useTourPackages } from '../services/pricingContext'
import { PricingNotice } from '../components/PricingProvider'
import HotelFeature from '../components/HotelFeature'
import VehiclePhotoCaption from '../components/VehiclePhotoCaption'
import PackageStayHotels from '../components/PackageStayHotels'
import { packageWithHotelOptions } from '../services/packageHotels'
import ReviewStars from '../components/ReviewStars'
import PartnerReviewPreview from '../components/PartnerReviewPreview'
import RotatingPhotos from '../components/RotatingPhotos'
import { clearSavedTripPlan } from '../services/tripPlanStorage'
import { hotelRoomPriceOnRequest, hotelSelectionValue, useRegisteredHotels } from '../services/hotelService'
import { recordHotelClick } from '../services/hotelOrdering'
import { driverSelectionValue, useRegisteredDrivers } from '../services/driverService'
import type { CatalogItem, CatalogKind, Hotel, RentalCar, TourPackage } from '../types'
import type { SiteContext } from '../components/SiteLayout'
import MapLocationLink from '../components/MapLocationLink'
import WhatsAppIcon from '../components/WhatsAppIcon'
import HeroTrustPoints from '../components/HeroTrustPoints'
import { createWhatsAppUrl } from '../services/bookingService'
import DownloadItineraryPdfButton from '../components/DownloadItineraryPdfButton'
import { tourPackagePdfData } from '../services/itineraryPdf'
import PackageComparison from '../components/PackageComparison'
import CallAssistance from '../components/CallAssistance'
import HolidayDestinations from '../components/HolidayDestinations'
import { regionBasePath, regionFromPath, regionHomePath } from '../data/regions'

function useBooking() {
  return useOutletContext<SiteContext>().openBooking
}

function kindFromPath(path: string): CatalogKind {
  if (/(?:^|\/)car-rentals(?:\/|$)/.test(path)) return 'car'
  if (/(?:^|\/)hotels(?:\/|$)/.test(path)) return 'hotel'
  return 'package'
}

function money(value: number) {
  return `₹${value.toLocaleString('en-IN', { minimumFractionDigits: Number.isInteger(value) ? 0 : 2, maximumFractionDigits: 2 })}`
}

function Eyebrow({ children }: { children: React.ReactNode }) {
  return <p className="eyebrow">{children}</p>
}

function SectionHeading({ eyebrow, title, copy, link, to }: { eyebrow: string; title: string; copy?: string; link?: string; to?: string }) {
  return <div className="section-heading"><div><Eyebrow>{eyebrow}</Eyebrow><h2>{title}</h2>{copy && <p>{copy}</p>}</div>{link && to && <Link className="text-link" to={to}>{link}<ArrowRight size={16} /></Link>}</div>
}

export function CatalogCard({ item: initialItem, kind, disabled }: { item: CatalogItem; kind: CatalogKind; disabled?: boolean }) {
  const openBooking = useBooking()
  const region = regionFromPath(useLocation().pathname)
  const routeFor: Record<CatalogKind, string> = { package: '/tour-packages', car: `${regionBasePath(region)}/car-rentals`, hotel: `${regionBasePath(region)}/hotels` }
  const [searchParams] = useSearchParams()
  const minimumSeats = Number(searchParams.get('seats')) || 0
  const seatingOptions = initialItem.kind === 'car' && !initialItem.registeredDriverId && initialItem.category === 'Tempo Traveller' ? rentalCars.filter((car) => car.category === 'Tempo Traveller' && car.seats >= minimumSeats) : []
  const [selectedVehicleId, setSelectedVehicleId] = useState(initialItem.id)
  const item: CatalogItem = seatingOptions.length > 0 ? seatingOptions.find((car) => car.id === selectedVehicleId) ?? seatingOptions[0] : initialItem
  const detailUrl = `${routeFor[kind]}/${item.id}`
  const underDevelopment = item.kind === 'package' && item.underDevelopment
  const hotelCardFeatures = item.kind === 'hotel' ? [...new Set([...item.highlights, ...item.facilities])].slice(0, 2) : []
  return (
    <article className={`catalog-card${underDevelopment ? ' is-under-development' : ''}${item.kind === 'car' ? ' vehicle-card' : ''}${item.kind === 'hotel' ? ' hotel-card' : ''}${item.kind === 'package' ? ' package-card' : ''}${disabled ? ' is-disabled' : ''}`}>
      {underDevelopment ? <div className="catalog-image"><img src={item.image} alt={`${item.name}, ${item.location}`} loading="lazy" /><span className="image-tag">Under development</span></div> : <Link to={detailUrl} className="catalog-image">{item.kind === 'hotel' && item.registeredHotelId ? <RotatingPhotos photos={item.gallery.map((photo, index) => ({ image: photo, alt: `${item.name}, hotel-provided photo ${index + 1}` }))} className="catalog-photo-rotation" label={`${item.name} hotel photos`} /> : <img src={item.image} alt={item.kind === 'hotel' ? 'Illustrative bedroom photo' : `${item.name}, ${item.location}`} loading="lazy" />}<span className={item.kind === 'hotel' ? 'image-tag hotel-category-tag' : 'image-tag'}>{item.kind === 'hotel' ? hotelCategoryLabel(item.category) : item.category}</span>{item.kind === 'hotel' && <span className="hotel-image-location"><MapPin size={13} aria-hidden="true" />{item.location.split('·')[0]}</span>}<span className="image-arrow"><ArrowUpRight size={17} /></span></Link>}
      <div className="catalog-content">{item.kind !== 'hotel' && <div className="catalog-meta"><span><MapPin size={13} /> {item.location.split('·')[0]}</span>{item.kind === 'package' && <span>{item.duration}</span>}</div>}
        {item.kind === 'package' && item.badge && <p className="eyebrow">{item.badge}</p>}
        {item.kind === 'car' && <VehiclePhotoCaption vehicle={item} />}
        {item.kind === 'car' && item.registeredDriverId && <p className="privacy-note">Driver: {item.driverDisplayName} · {item.maskedPhone}</p>}
        {underDevelopment ? <div className="catalog-title"><h3>{item.name}</h3></div> : <Link to={detailUrl} className="catalog-title"><h3>{seatingOptions.length ? 'Tempo Traveller' : item.name}</h3></Link>}{item.kind !== 'hotel' && <p className="card-copy">{underDevelopment ? 'We’re working on this package. Please explore Deluxe or Premium for now.' : item.description}</p>}
        {item.kind === 'hotel' && <>{item.registeredHotelId && <div className="hotel-card-rating"><ReviewStars rating={item.hotelAverageRating ?? 0} label={item.hotelAverageRating ? `${item.hotelAverageRating.toFixed(1)} out of 5 stars from ${item.hotelReviewCount} reviews` : 'No hotel ratings yet'} /><span>{item.hotelAverageRating ? `${item.hotelAverageRating.toFixed(1)} · ${item.hotelReviewCount} ${item.hotelReviewCount === 1 ? 'review' : 'reviews'}` : 'No ratings yet'}</span></div>}{hotelCardFeatures.length > 0 && <ul className="hotel-card-highlights hotel-feature-list" aria-label="Key features">{hotelCardFeatures.map((feature) => <li key={feature} title={feature}><HotelFeature label={feature} /></li>)}</ul>}</>}
        {seatingOptions.length > 0 && <label className="vehicle-seat-select">Seating capacity<select value={item.id} onChange={(event) => setSelectedVehicleId(event.target.value)}>{seatingOptions.map((vehicle) => <option key={vehicle.id} value={vehicle.id}>{vehicle.seats}-seater</option>)}</select></label>}
        {item.kind === 'hotel' && <div className="hotel-card-rooms"><span>Room types</span><ul aria-label="Available room types">{(item.roomRates ? item.roomRates.map((room) => room.roomType === roomDetailsOnRequest ? 'Room details on request' : `${room.roomType}${room.price === 0 ? ' · Price on request' : ''}`) : item.roomTypes.map(hotelRoomTypeName)).map((room) => <li key={room}>{room}</li>)}</ul></div>}
        {item.kind === 'hotel' && <MapLocationLink location={item} />}
        {item.kind === 'hotel' && item.exactLocation && <p className="hotel-exact-location"><MapPin size={14} aria-hidden="true" /> {hotelLocationLabel(item)}</p>}
        <div className={`catalog-bottom${kind === 'package' ? ' package-card-bottom' : ''}`}>
          {item.kind === 'hotel' ? <HotelRates hotel={item} compact showInclusions showSeasonNotice={false} /> : item.kind === 'car' && item.priceOnEnquiry ? <p className="price">Price on enquiry</p> : <p className="price">{item.kind === 'car' && !item.registeredDriverId && <OfferPrice price={item.price} />}{item.kind === 'package' && <RegularPrice price={item.price} originalPrice={item.originalPrice} discountPercent={item.discountPercent} />}{money(item.price)}<small>{kind === 'package' ? ' / person' : ' / day from'}</small>{item.kind === 'package' && !underDevelopment && <small className="price-inclusions">{hotelPackagePriceInclusions}</small>}</p>}
          {kind === 'package' ? <div className="package-card-actions">
            {underDevelopment ? <button className="button button-mini package-explore" disabled>Explore Now <ArrowUpRight size={14} /></button> : <Link className="button button-mini package-explore" to={detailUrl}>Explore Now <ArrowUpRight size={14} /></Link>}
            <button className="button button-mini" disabled={underDevelopment} onClick={() => openBooking(kind, item.name)}>Book Now <ArrowRight size={14} /></button>
            {!underDevelopment && <PackageComparison className="button-mini" />}
          </div> : item.kind === 'hotel' ? <div className="hotel-card-actions package-card-actions"><Link className="button button-mini package-explore" to={detailUrl}>Explore Now <ArrowUpRight size={14} /></Link><button className="button button-mini" onClick={() => openBooking(kind, hotelSelectionValue(item))}>Book Now <ArrowRight size={14} /></button><HotelCompareLink region={region} hotelId={item.id} /></div> : <button className="button button-mini" onClick={() => openBooking(kind, item.kind === 'car' ? driverSelectionValue(item) : item.name)}>Book Now <ArrowRight size={14} /></button>}
        </div>
      </div>
    </article>
  )
}

export function HomePage() {
  const { openBooking, maintenanceMode } = useOutletContext<SiteContext>()
  const tourPackages = useTourPackages()
  const [showAllShortcuts, setShowAllShortcuts] = useState(false)

  return <>
    <HolidayDestinations destination="kashmir" />
    <section className="home-hero">
      <div className="hero-content page-width"><Eyebrow>Your Kashmir, thoughtfully planned</Eyebrow><h1>Experience Kashmir<br /><em>Beyond Expectations.</em></h1><p>Where Kashmir&apos;s natural beauty meets warm hospitality, memorable stays and genuine local care.</p>
        <HeroTrustPoints />
      </div>
    </section>
    <section className="home-shortcuts">
      <nav id="home-shortcut-options" className="home-shortcut-grid page-width" aria-label="Explore AVELOF">
        <Link className="home-shortcut-link" to="/kashmir-trip-planner"><span className="home-shortcut-icon"><span className="quick-plan-timer" aria-hidden="true"><Timer size={26} /><span>30</span></span></span><span>Plan in 30 Seconds</span></Link>
        <a className={maintenanceMode ? "home-shortcut-link is-disabled" : "home-shortcut-link"} href={maintenanceMode ? "#" : "#custom-trip"} onClick={maintenanceMode ? (e) => e.preventDefault() : undefined}><span className="home-shortcut-icon trip-plan-icon" aria-hidden="true"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" /><path d="M8 2v4M16 2v4M3 10h18" /><PlaneTakeoff className="trip-plan-plane" x={5} y={10} width={14} height={11} /></svg></span><span>Plan a trip</span></a>
        {maintenanceMode ? <span className="home-shortcut-link is-disabled"><span className="home-shortcut-icon"><Package size={20} aria-hidden="true" /></span><span>Packages</span></span> : <Link className="home-shortcut-link" to="/tour-packages"><span className="home-shortcut-icon"><Package size={20} aria-hidden="true" /></span><span>Packages</span></Link>}
        {maintenanceMode ? <span className="home-shortcut-link is-disabled"><span className="home-shortcut-icon"><BedDouble size={20} aria-hidden="true" /></span><span>Hotels</span></span> : <Link className="home-shortcut-link" to="/hotels"><span className="home-shortcut-icon"><BedDouble size={20} aria-hidden="true" /></span><span>Hotels</span></Link>}
        {maintenanceMode ? <span className="home-shortcut-link is-disabled"><span className="home-shortcut-icon"><CarFront size={20} aria-hidden="true" /></span><span>Cabs</span></span> : <Link className="home-shortcut-link" to="/car-rentals"><span className="home-shortcut-icon"><CarFront size={20} aria-hidden="true" /></span><span>Cabs</span></Link>}
        <Link className="home-shortcut-link" to="/destinations"><span className="home-shortcut-icon"><MapPin size={20} aria-hidden="true" /></span><span>Places</span></Link>
        {showAllShortcuts && <>
          {maintenanceMode ? <span className="home-shortcut-link is-disabled"><span className="home-shortcut-icon"><MountainSnow size={20} aria-hidden="true" /></span><span>Local Trips</span></span> : <Link className="home-shortcut-link" to="/local-trips"><span className="home-shortcut-icon"><MountainSnow size={20} aria-hidden="true" /></span><span>Local Trips</span></Link>}
          <Link className="home-shortcut-link" to="/drivers"><span className="home-shortcut-icon"><UserRound size={20} aria-hidden="true" /></span><span>Drivers</span></Link>
          <Link className="home-shortcut-link" to="/activities"><span className="home-shortcut-icon"><Sparkles size={20} aria-hidden="true" /></span><span>Activities</span></Link>
          <Link className="home-shortcut-link" to="/food-and-shopping"><span className="home-shortcut-icon"><ShoppingBag size={20} aria-hidden="true" /></span><span>Food &amp; Shopping</span></Link>
          <Link className="home-shortcut-link" to="/my-enquiries"><span className="home-shortcut-icon"><ClipboardList size={20} aria-hidden="true" /></span><span>Bookings</span></Link>
          <Link className="home-shortcut-link" to="/food-and-shopping#handicrafts"><span className="home-shortcut-icon"><Scissors size={20} aria-hidden="true" /></span><span>Handicrafts</span></Link>
        </>}
      </nav>
      <div className="page-width home-shortcut-toggle"><button type="button" className="text-link" aria-expanded={showAllShortcuts} aria-controls="home-shortcut-options" onClick={() => setShowAllShortcuts((current) => !current)}>{showAllShortcuts ? 'View less' : 'View more'}</button></div>
      <div className="page-width"><CallAssistance /></div>
    </section>
    <section className="section page-width reasons-section">
      <SectionHeading eyebrow="Why choose AVELOF?" title={'Your Kashmir holiday,\nthoughtfully brought together.'} copy="Local knowledge, stays, transportation and personal assistance—all in one place as you plan your journey." />
      <div className="reason-grid">
        <article><span><Compass size={19} /></span><h3>Rooted in Kashmir</h3><p>Local knowledge helps you explore the valley with a better sense of place.</p></article>
        <article><span><BedDouble size={19} /></span><h3>Stays for your plans</h3><p>Explore accommodation options for different travel styles and budgets.</p></article>
        <article><span><CarFront size={19} /></span><h3>Comfortable local transport</h3><p>Find vehicles and plan journeys around your route and group.</p></article>
        <article><span><Route size={19} /></span><h3>Personal travel assistance</h3><p>Get help coordinating stays, sightseeing and transportation for your trip.</p></article>
      </div>
    </section>
    <TripPlanner />
    <section className="section page-width feature-section"><SectionHeading eyebrow="Everything for your Kashmir holiday" title={'Your stay. Your journey.\nYour Kashmir experience.'} copy="From handpicked stays and comfortable transportation to thoughtfully arranged tours, bring your Kashmir holiday together in one place." link="See all packages" to="/tour-packages" /><div className="catalog-grid home-package-grid">{tourPackages.map((item) => <CatalogCard key={item.id} item={item} kind="package" disabled={maintenanceMode} />)}</div></section>
    <section className="section page-width split-promo"><div className="promo-photo"><img src={rentalCars[1].image} alt="Comfortable vehicle for Kashmir mountain travel" loading="lazy" /><span>THE VALLEY, YOUR WAY</span></div><div className="promo-copy"><Eyebrow>Go at your own pace</Eyebrow><h2>Good roads.<br /><em>Better company.</em></h2><p>From a quick Srinagar pickup to a week on the mountain roads, travel with a local driver who knows the turns and the stories.</p><div className="service-points"><span><Check size={15} /> Comfortable vehicles</span><span><Check size={15} /> Local, experienced drivers</span><span><Check size={15} /> Routes made around you</span></div>{maintenanceMode ? <button className="button button-dark" disabled title="Temporarily disabled during maintenance">Explore car rentals <ArrowRight size={16} /></button> : <Link className="button button-dark" to="/car-rentals">Explore car rentals <ArrowRight size={16} /></Link>}</div></section>
    <section className="stay-strip"><div className="page-width stay-content"><div><Eyebrow>Stay a little longer</Eyebrow><h2>From lake mornings<br />to mountain evenings.</h2><p>Explore approved hotels and houseboats, with room rates and optional meals shown by each property.</p>{maintenanceMode ? <button className="button button-ivory" disabled title="Temporarily disabled during maintenance">Find your stay <ArrowRight size={16} /></button> : <Link className="button button-ivory" to="/hotels">Find your stay <ArrowRight size={16} /></Link>}</div><div className="stay-image"><BedDouble size={120} strokeWidth={1} aria-hidden="true" /></div></div></section>
    <section className="final-cta page-width"><div><Eyebrow>Your Kashmir, your way</Eyebrow><h2>Let’s make room<br /><em>for the unexpected.</em></h2></div><div><p>Tell us what you’re dreaming about. We’ll help shape the rest.</p><button className="button button-dark" onClick={() => openBooking('package')}>Start a conversation <ArrowUpRight size={16} /></button></div></section>
  </>
}

export function CollectionPage() {
  const packages = useTourPackages()
  const pricing = usePricing()
  const location = useLocation()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const kind = kindFromPath(location.pathname)
  const registered = useRegisteredHotels(kind === 'hotel')
  const navigationState = location.state as { tripReturn?: { sectionId?: string; returnPath?: string } } | null
  const tripReturn = kind === 'hotel'
    && (navigationState?.tripReturn?.sectionId === 'custom-trip' || navigationState?.tripReturn?.sectionId === 'package-planner')
    && (navigationState.tripReturn.returnPath === '/' || navigationState.tripReturn.returnPath === '/tour-packages')
    ? navigationState.tripReturn as { sectionId: string; returnPath: string }
    : null
  const previousPath = useRef(location.pathname)
  const tripReturnRef = useRef(tripReturn)
  useEffect(() => {
    if (tripReturn) tripReturnRef.current = tripReturn
  }, [tripReturn])
  useEffect(() => {
    const previous = previousPath.current
    if (previous === '/hotels' && location.pathname !== '/hotels') {
      const returnContext = tripReturnRef.current
      if (returnContext && location.pathname !== returnContext.returnPath) clearSavedTripPlan(returnContext.sectionId)
      tripReturnRef.current = null
    }
    previousPath.current = location.pathname
  }, [location.pathname])
  const items = kind === 'car' ? rentalCars.filter((car) => car.category !== 'Tempo Traveller' || car.id === 'tempo-traveller') : kind === 'hotel' ? registered.hotels : packages
  const hotelLocations = [...new Set(items.map((item) => item.location))]
  const hotelSearchOptions = kind === 'hotel' ? [...new Set(items.flatMap((item) => [item.name, item.location]))].sort((a, b) => a.localeCompare(b)) : []
  const category = searchParams.get('category') ?? 'All'
  const requestedPrice = searchParams.get('price') ?? 'all'
  const priceRange = hotelPriceRanges.find((range) => range.value === requestedPrice)
  const priceFilter = priceRange || requestedPrice === 'above-10500' ? requestedPrice : 'all'
  const locationFilter = searchParams.get('location') ?? 'all'
  const hotelSearch = searchParams.get('q') ?? ''
  const searchWords = hotelSearch.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const requestedType = searchParams.get('type')
  const typeFilter = propertyTypes.find((type) => type === requestedType) ?? 'all'
  const typeItems = kind === 'hotel' && typeFilter !== 'all' ? items.filter((item) => item.kind === 'hotel' && propertyTypeOf(item) === typeFilter) : items
  const seats = searchParams.get('seats') ?? 'all'
  const updateFilter = (key: string, value: string, defaultValue: string) => {
    const next = new URLSearchParams(searchParams)
    if (value === defaultValue) next.delete(key)
    else next.set(key, value)
    setSearchParams(next, { replace: true })
  }
  const headings: Record<CatalogKind, { label: string; title: string; copy: string }> = {
    package: { label: 'Journeys through Kashmir', title: 'Find your kind of journey.', copy: 'Small-group and private routes, shaped by local knowledge and a little breathing room.' },
    car: { label: 'The open road', title: 'The valley, at your pace.', copy: 'Comfortable vehicles and local drivers for airport transfers, day trips and longer journeys.' },
    hotel: { label: 'A place to land', title: 'Stay somewhere that feels right.', copy: 'Explore approved hotels and houseboats across Kashmir. Each listing shows its own room rates and meal options.' },
  }
  const categories = ['All', ...new Set(typeItems.map((item) => item.category))]
  const filtered = typeItems.filter((item) => {
    const matchPrice = kind !== 'hotel' || priceFilter === 'all'
      || item.price > 0 && (priceFilter === 'above-10500' ? item.price > 10500
        : Boolean(priceRange && item.price >= priceRange.minimum && (priceRange.maximum === 10500 ? item.price <= priceRange.maximum : item.price < priceRange.maximum)))
    const matchSeats = kind !== 'car' || seats === 'all' || (item as RentalCar).seats >= Number(seats) || (item.kind === 'car' && !item.registeredDriverId && item.category === 'Tempo Traveller' && rentalCars.some((car) => car.category === 'Tempo Traveller' && car.seats >= Number(seats)))
    const matchLocation = kind !== 'hotel' || locationFilter === 'all' || item.location === locationFilter
    const matchSearch = kind !== 'hotel' || searchWords.every((word) => `${item.name} ${item.location}`.toLowerCase().includes(word))
    return (category === 'All' || item.category === category) && matchPrice && matchSeats && matchLocation && matchSearch
  })

  return <>
    <section className="page-hero"><div className="page-width"><div className="breadcrumb"><BackButton /><Link to="/">Home</Link><span>/</span><span>{headings[kind].label}</span></div><Eyebrow>{headings[kind].label}</Eyebrow><h1>{headings[kind].title}</h1><p>{headings[kind].copy}</p>{kind === 'car' && <Link className="button button-outline" to="/drivers">Meet our drivers <ArrowRight size={16} /></Link>}{kind === 'hotel' && tripReturn && <button className="button button-outline trip-return-button" type="button" onClick={() => navigate(-1)}><ArrowLeft size={16} /> Back to your trip</button>}</div></section>
    <section className="catalog-page page-width">
      {kind === 'hotel' && <div className="filters-bar hotel-search-bar"><label htmlFor="hotel-search"><span>Search hotels and houseboats</span><input id="hotel-search" type="search" list="hotel-search-options" placeholder="Hotel name or location" maxLength={100} value={hotelSearch} onChange={(event) => updateFilter('q', event.target.value, '')} /></label><datalist id="hotel-search-options">{hotelSearchOptions.map((value) => <option key={value} value={value} />)}</datalist>{hotelSearch && <button type="button" className="text-link" onClick={() => updateFilter('q', '', '')}>Clear search</button>}</div>}
      <CallAssistance />
      {kind === 'package' && <><PricingNotice /><div className="package-comparison-intro"><div><h2>Which package suits you?</h2><p>Deluxe essentials, Premium upgrades, or our most complete Luxury journey.</p></div><PackageComparison /></div></>}
      {kind === 'hotel' && <>{registered.loading && <p role="status">Loading registered stays...</p>}{registered.error && <p className="enquiry-error" role="alert">{registered.error} <button className="text-link" onClick={registered.reload}>Retry loading hotels</button></p>}</>}
      {kind === 'hotel' && <div className="filters-bar">
        <div className="filter-guidance"><strong>Need help choosing?</strong><p>Our local team can help you find the right fit.</p></div>
        <div className="stay-type-filter" role="group" aria-label="Stay type">{(['all', ...propertyTypes] as const).map((type) => <button key={type} type="button" className={typeFilter === type ? 'is-active' : ''} aria-pressed={typeFilter === type} onClick={() => { const next = new URLSearchParams(searchParams); next.delete('category'); if (type === 'all') next.delete('type'); else next.set('type', type); setSearchParams(next, { replace: true }) }}>{type === 'all' ? 'All stays' : `${type}s`}</button>)}</div>
        <label><span>Category</span><select value={category} onChange={(event) => updateFilter('category', event.target.value, 'All')}>{categories.map((value) => <option key={value} value={value}>{kind === 'hotel' ? hotelCategoryLabel(value) : value}</option>)}</select></label>
        <label><span>Location</span><select value={locationFilter} onChange={(event) => updateFilter('location', event.target.value, 'all')}><option value="all">All locations</option>{hotelLocations.map((value) => <option key={value}>{value}</option>)}</select></label>
        <label><span>Price</span><select value={priceFilter} onChange={(event) => updateFilter('price', event.target.value, 'all')}><option value="all">Any price</option>{hotelPriceRanges.map((range) => <option key={range.value} value={range.value}>{range.label}</option>)}<option value="above-10500">Above ₹10,500</option></select></label>
        <span className="result-count">{filtered.length} {filtered.length === 1 ? 'option' : 'options'}</span>
      </div>}
      {kind === 'package' && (pricing.loading || pricing.error) ? null : filtered.length ? <div className="catalog-grid">{filtered.map((item) => <CatalogCard key={item.id} item={item} kind={kind} />)}</div> : kind === 'hotel' && !items.length ? !registered.loading && !registered.error && <div className="empty-state"><BedDouble size={28} /><h2>No approved stays yet</h2><p>New hotels and houseboats will appear here after registration and AVELOF approval.</p><Link className="button button-outline" to="/register-hotel">Register your hotel or houseboat</Link></div> : <div className="empty-state"><Compass size={28} /><h2>No matches just yet</h2><p>Try another category or clear a filter to see more of Kashmir.</p><button className="button button-outline" onClick={() => setSearchParams({}, { replace: true })}>Clear filters</button></div>}
    </section>
    {kind === 'package' && <TripPlanner sectionId="package-planner" />}
    <section className="catalog-note page-width"><div><Eyebrow>Need help?</Eyebrow><h2>Looking for something?</h2><p>Have a question about availability, pricing, or choosing the right option? Contact our team and we’ll help.</p></div><Link className="button button-dark" to="/contact">Contact us <ArrowUpRight size={16} /></Link></section>
  </>
}

export function DetailPage() {
  const packages = useTourPackages()
  const pricing = usePricing()
  const { slug = '' } = useParams()
  const location = useLocation()
  const region = regionFromPath(location.pathname)
  const routeFor: Record<CatalogKind, string> = { package: '/tour-packages', car: `${regionBasePath(region)}/car-rentals`, hotel: `${regionBasePath(region)}/hotels` }
  const navigate = useNavigate()
  const kind = kindFromPath(location.pathname)
  const registered = useRegisteredHotels(kind === 'hotel' && /^[a-f0-9-]{36}$/.test(slug), slug, region)
  const drivers = useRegisteredDrivers(kind === 'car' && /^[a-f0-9-]{36}$/.test(slug), slug, region)
  useEffect(() => { if (kind === 'hotel' && /^[a-f0-9-]{36}$/.test(slug)) recordHotelClick(slug) }, [kind, slug])
  const detailState = location.state as { tripReturn?: { sectionId?: string; returnPath?: string } } | null
  const tripReturn = kind === 'hotel'
    && (detailState?.tripReturn?.sectionId === 'custom-trip' || detailState?.tripReturn?.sectionId === 'package-planner')
    && (detailState.tripReturn.returnPath === '/' || detailState.tripReturn.returnPath === '/tour-packages')
  const item = [...(kind === 'package' ? packages : kind === 'car' ? rentalCars : []), ...registered.hotels, ...drivers.cars].find((candidate) => candidate.id === slug)
  const book = useBooking()
  const openBooking = (bookingKind: CatalogKind, name: string) => book(bookingKind, item?.kind === 'hotel' ? hotelSelectionValue(item) : item?.kind === 'car' ? driverSelectionValue(item) : name)
  if (kind === 'package' && (pricing.loading || pricing.error)) return <section className="section page-width"><div className="page-back-line"><BackButton /><div><PricingNotice /></div></div></section>
  if (!item && drivers.loading) return <section className="section page-width"><div className="page-back-line"><BackButton /><p role="status">Loading vehicle...</p></div></section>
  if (!item && drivers.error) return <section className="section page-width"><div className="page-back-line"><BackButton /><p role="alert" className="enquiry-error">{drivers.error}</p></div><button onClick={drivers.reload}>Retry loading vehicle</button></section>
  if (!item && registered.loading) return <section className="section page-width"><div className="page-back-line"><BackButton /><p role="status">Loading hotel...</p></div></section>
  if (!item && registered.error) return <section className="section page-width"><div className="page-back-line"><BackButton /><p className="enquiry-error" role="alert">{registered.error}</p></div><button className="button button-outline" onClick={registered.reload}>Retry loading hotel</button></section>
  if (!item) return <NotFoundPage />
  if (item.kind === 'package' && item.underDevelopment) return <section className="section page-width"><div className="page-back-line"><BackButton /><Eyebrow>Under development</Eyebrow></div><h1>{item.name}</h1><p>We’re working on this package. Please explore Deluxe or Premium for now.</p><Link className="text-link" to="/tour-packages">Explore other packages <ArrowRight size={16} /></Link></section>

  return <>
    <section className={`detail-top page-width${item.kind === 'package' ? ' package-detail-top' : ''}`}><div className="breadcrumb"><BackButton /><Link to={regionHomePath(region)}>Home</Link><span>/</span><Link to={routeFor[kind]}>{kind === 'package' ? 'Tour packages' : kind === 'car' ? 'Car rentals' : 'Stays'}</Link><span>/</span><span>{item.name}</span></div><div className="detail-heading"><div><Eyebrow>{item.kind === 'hotel' ? hotelCategoryLabel(item.category) : item.category} · {item.location}</Eyebrow>
      <div className="detail-title-row"><h1>{item.name}</h1>{item.kind === 'package' && <PackageComparison />}</div>
      {item.kind === 'package' && item.badge && <p className="eyebrow">{item.badge}</p>}
      <p>{item.description}</p>{item.kind === 'package' && <div className="package-hero-facts" role="list" aria-label="Package highlights"><span role="listitem"><CalendarDays size={18} aria-hidden="true" />{item.duration}</span>      <span role="listitem"><BedDouble size={18} aria-hidden="true" />{item.inclusions.some((entry) => /breakfast and dinner/i.test(entry)) ? 'Hotels with breakfast & dinner' : 'Hotels with breakfast'}</span><span role="listitem"><CarFront size={18} aria-hidden="true" />Private vehicle & local driver</span><span role="listitem"><Compass size={18} aria-hidden="true" />Sightseeing included</span></div>}</div>{item.kind === 'car' && <button className="button button-dark" onClick={() => openBooking(kind, item.name)}>Book Now <ArrowRight size={16} /></button>}</div>{item.kind === 'hotel' && <div className="hotel-heading-summary"><HotelSummary item={item} /></div>}{tripReturn && <button className="button button-outline trip-return-button" type="button" onClick={() => navigate(-1)}><ArrowLeft size={16} /> Back to your trip</button>}</section>
    {item.kind === 'car' ? <section className="vehicle-detail-photo page-width"><img src={item.image} alt={`${item.name} model reference`} /><VehiclePhotoCaption vehicle={item} /></section> : item.kind === 'hotel' ? <section className="hotel-detail-photo page-width">{item.registeredHotelId ? <><RotatingPhotos photos={item.gallery.map((photo, index) => ({ image: photo, alt: `${item.name}, hotel-provided photo ${index + 1}` }))} className="hotel-photo-carousel" label={`${item.name} hotel photos`} /><p className="privacy-note">Hotel-provided photos reviewed for listing. Category labels are AVELOF categories, not official star certifications.</p></> : <><img src={item.image} alt={`${item.name}, illustrative bedroom photo`} /><p className="privacy-note">Illustrative bedroom photo, not a verified image of this property.</p></>}</section> : <><section className="detail-gallery page-width"><img className="gallery-main" src={item.gallery[0]} alt={item.galleryAlts?.[0] ?? `${item.name}, illustrative travel photo`} /><img src={item.gallery[1] ?? item.image} alt={item.galleryAlts?.[1] ?? `${item.name}, illustrative travel view`} /><img src={item.gallery[2] ?? item.image} alt={item.galleryAlts?.[2] ?? `${item.name}, illustrative travel detail`} /></section><p className="privacy-note page-width package-image-note">Illustrative travel and stay photos. The listed hotels and their availability are confirmed separately.</p></>}
    {((item.kind === 'hotel' && item.registeredHotelId) || (item.kind === 'car' && item.registeredDriverId)) && <div className="page-width"><PartnerReviewPreview key={item.id} kind={item.kind === 'hotel' ? 'hotel' : 'driver'} subjectId={(item.kind === 'hotel' ? item.registeredHotelId : item.registeredDriverId)!} name={item.kind === 'hotel' ? item.name : item.driverDisplayName || item.name} reviewsPath={`${regionBasePath(region)}/${item.kind === 'hotel' ? 'hotels' : 'drivers'}/${encodeURIComponent((item.kind === 'hotel' ? item.registeredHotelId : item.registeredDriverId)!)}/reviews`} /></div>}
    <div className={`detail-layout page-width${item.kind === 'package' ? ' package-detail-layout' : item.kind === 'hotel' ? ' hotel-detail-layout' : ''}`}><div className="detail-body">
      {kind === 'package' && <PackageDetail item={item as TourPackage} />}
      {kind === 'car' && <CarDetail item={item as RentalCar} />}
      {kind === 'hotel' && <HotelDetail item={item as Hotel} />}
      {item.kind === 'hotel' && <div className="hotel-end-booking"><button className="button button-dark" onClick={() => openBooking(kind, item.name)}>Book Now <ArrowRight size={16} aria-hidden="true" /></button></div>}
      {item.kind === 'package' && <div className="package-end-booking"><button className="button button-dark" onClick={() => openBooking(kind, item.name)}>Book Now <ArrowRight size={16} aria-hidden="true" /></button></div>}
      <section className="detail-related"><Eyebrow>Keep exploring</Eyebrow><h2>More ways to see {region}</h2><div className="related-links"><Link to={region === 'Kashmir' ? '/tour-packages' : regionHomePath(region)}>Journeys <ArrowRight size={15} /></Link><Link to={region === 'Jammu' ? '/jammu/drivers' : routeFor.car}>Local transport <ArrowRight size={15} /></Link><Link to={routeFor.hotel}>Hotels <ArrowRight size={15} /></Link></div></section>
    </div><aside className="detail-aside"><Eyebrow>{item.kind === 'hotel' ? 'Room rate' : item.kind === 'car' && item.priceOnEnquiry ? 'Rental fare' : 'From'}</Eyebrow>{item.kind === 'hotel' ? <HotelRates hotel={item} compact /> : item.kind === 'car' && item.priceOnEnquiry ? <strong className="quote-only-price">Price on enquiry</strong> : <>{item.kind === 'car' && !item.registeredDriverId && <OfferPrice price={item.price} />}{item.kind === 'package' && <RegularPrice price={item.price} originalPrice={item.originalPrice} discountPercent={item.discountPercent} />}<strong>{money(item.price)}</strong><span>{kind === 'package' ? 'per person' : 'per day, estimated'}</span></>}<p>Final price depends on dates, availability and the details of your trip. We’ll confirm everything with you directly.</p>{item.kind === 'hotel' ? <div className="hotel-detail-actions"><button className="button button-dark" onClick={() => openBooking(kind, item.name)}>Book Now <ArrowRight size={16} /></button><HotelCompareLink region={region} hotelId={item.id} /></div> : <button className="button button-dark" onClick={() => openBooking(kind, item.name)}>Book Now <ArrowRight size={16} /></button>}</aside></div>
  </>
}

function showPackageStay(event: MouseEvent<HTMLAnchorElement>, stayIndex: number) {
  const card = document.getElementById(`package-stay-${stayIndex}`)
  if (!card) return
  event.preventDefault()
  card.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'center' })
  card.focus({ preventScroll: true })
  card.classList.remove('package-stay-highlight')
  void card.offsetWidth
  card.classList.add('package-stay-highlight')
}

function ItineraryStayDetail({ stop, stays }: { stop: TourPackage['itinerary'][number]; stays: TourPackage['stays'] }) {
  const link = stop.stayLink
  const start = link ? stop.detail.indexOf(link.text) : -1
  const stay = link ? stays[link.stayIndex] : undefined
  if (!link || start < 0 || !stay) return <>{stop.detail}</>
  return <>{stop.detail.slice(0, start)}<a className="package-itinerary-stay-link" href={`#package-stay-${link.stayIndex}`} onClick={(event) => showPackageStay(event, link.stayIndex)} aria-label={`${link.text} – view ${stay.location} stay options`}>{link.text}</a>{stop.detail.slice(start + link.text.length)}</>
}

function PackageDetail({ item }: { item: TourPackage }) {
  const registered = useRegisteredHotels(true)
  const pdfItem = packageWithHotelOptions(item, registered.hotels)
  return <>
    <section className="detail-section package-standard" aria-label="Hotel category and guide"><h2>Your stay & guide</h2><p><strong>{item.hotelStandard}</strong></p><p>{item.tourGuide}</p><p className="privacy-note">Hotel categories describe the requested stay standard; individual properties and official classifications are confirmed separately.</p></section>
    <section className="detail-section package-journey" aria-labelledby="package-journey-title"><Eyebrow>The journey</Eyebrow><h2 id="package-journey-title">Your Kashmir escape</h2><p>{item.description} This route is a starting point: our team can adjust the pace, stays and experiences around your travel dates.</p><ul className="package-route" aria-label="Journey destinations">{item.location.split(' · ').map((place) => <li key={place}><MapPin size={16} aria-hidden="true" />{place}</li>)}</ul><div className="package-stay-summary"><BedDouble size={22} aria-hidden="true" /><div><h3>{item.duration}</h3><p>{item.stay}</p></div></div>{registered.loading && <p role="status">Loading possible stays...</p>}{registered.error && <p className="enquiry-error" role="alert">{registered.error} <button className="text-link" onClick={registered.reload}>Retry loading hotels</button></p>}<div className="package-stay-grid">{item.stays.map((stay, index) => <article id={`package-stay-${index}`} tabIndex={-1} key={`${stay.location}-${stay.hotel}`}><span className="package-stay-nights">{stay.nights} {stay.nights === 1 ? 'night' : 'nights'}</span><h3>{stay.location}</h3><PackageStayHotels item={item} stay={stay} hotels={registered.hotels} /></article>)}</div><div className="package-transport"><CarFront size={22} aria-hidden="true" /><div><h3>Getting around</h3><p>{item.transport}</p></div></div></section>
    <section className="detail-section" aria-labelledby="package-itinerary-title"><Eyebrow>Day by day</Eyebrow><h2 id="package-itinerary-title">A considered itinerary</h2><div className="package-itinerary">{item.itinerary.map((stop, index) => {
      const Icon = index === 0 ? PlaneLanding : index === item.itinerary.length - 1 ? PlaneTakeoff : packagePlaceIcon(stop.title)
      return <article key={stop.day}><div className="package-day-marker"><span>{stop.day}</span><Icon size={22} aria-hidden="true" /></div><div className="package-day-copy"><h3>{stop.title}</h3><p><ItineraryStayDetail stop={stop} stays={item.stays} /></p></div></article>
    })}</div></section>
    <section className="detail-section" aria-labelledby="package-experiences-title"><Eyebrow>Along the way</Eyebrow><h2 id="package-experiences-title">Experiences to look forward to</h2><ul className="package-experiences">{item.experiences.map((experience) => {
      const Icon = packagePlaceIcon(experience)
      return <li key={experience}><span className="package-experience-icon"><Icon size={25} aria-hidden="true" /></span><span>{experience}</span></li>
    })}</ul></section>
    <IncludedLists inclusions={item.inclusions} exclusions={item.exclusions} enhanced />
    <div className="package-pdf-download"><DownloadItineraryPdfButton data={tourPackagePdfData(pdfItem)} label={`Download ${item.name} package PDF`} /></div>
    <section className="detail-section package-notes" aria-labelledby="package-notes-title"><Eyebrow>Good to know</Eyebrow><h2 id="package-notes-title">A few practical notes</h2><div className="package-notes-grid"><article><MountainSnow size={23} aria-hidden="true" /><div><h3>Mountain weather</h3><p>Travel conditions in the mountains can change with the season.</p></div></article><article><Route size={23} aria-hidden="true" /><div><h3>A flexible route</h3><p>Sightseeing order may be adjusted for weather, road access or local conditions.</p></div></article><article><CalendarDays size={23} aria-hidden="true" /><div><h3>Plan optional extras</h3><p>Optional activities and tickets are subject to availability.</p></div></article></div></section>
    <section className="detail-section package-faq" aria-labelledby="package-faq-title"><Eyebrow>Frequently asked</Eyebrow><h2 id="package-faq-title">Before you decide.</h2><div className="faq-list"><details><summary><span><Route size={20} aria-hidden="true" />Can this itinerary be changed?</span><Plus size={18} aria-hidden="true" /></summary><p>Yes. This route is a starting point. Share your dates, interests and preferred pace and our team can suggest adjustments.</p></details><details><summary><span><PlaneTakeoff size={20} aria-hidden="true" />Are flights included?</span><Plus size={18} aria-hidden="true" /></summary><p>No. Flights, travel insurance and optional activities are not included unless explicitly listed in your final written quote.</p></details><details><summary><span><CalendarDays size={20} aria-hidden="true" />When is the best time to visit?</span><Plus size={18} aria-hidden="true" /></summary><p>Kashmir changes with the seasons. Tell us what you hope to experience and we can help you choose dates and plan for seasonal conditions.</p></details></div></section>
  </>
}

function packagePlaceIcon(text: string) {
  if (text.includes('Gulmarg')) return MountainSnow
  if (text.includes('Pahalgam')) return Trees
  if (text.includes('Srinagar')) return Sailboat
  return Route
}

function CarDetail({ item }: { item: RentalCar }) {
  return <>
    {item.registeredDriverId ? <section className="detail-section"><Eyebrow>Approved driver</Eyebrow><h2>{item.driverDisplayName}</h2>{item.driverPhoto && <img className="driver-detail-photo" src={item.driverPhoto} alt={`Portrait of ${item.driverDisplayName}`} />}<p>{item.name} · {item.maskedPhone}</p><div className="spec-grid"><span><Users />{item.seats} seats</span><span><MapPin />Based in {item.location}</span></div><Link className="text-link" to="/drivers">Meet all our drivers <ArrowRight size={16} /></Link></section> : <>
      <section className="detail-section"><Eyebrow>Vehicle details</Eyebrow><h2>Comfort for the miles ahead.</h2><p>{item.description} Share your route and group size with our team so we can confirm the right vehicle and a clear fare.</p><div className="spec-grid"><span><Users />{item.seats} seats</span><span><Check />{item.ac ? 'Air conditioned' : 'Non-AC'}</span><span><Plus />{item.luggage}</span><span><MapPin />Based in {item.location}</span></div></section>
      <section className="detail-section"><Eyebrow>Available trip types</Eyebrow><h2>Where can we take you?</h2><ul className="detail-list">{item.tripTypes.map((type) => <li key={type}>{type}</li>)}</ul></section>
      <section className="detail-section"><Eyebrow>Rental information</Eyebrow><h2>Before you set off</h2><ul className="detail-list">{item.conditions.map((condition) => <li key={condition}>{condition}</li>)}</ul><p>We’ll confirm route, driver details, inclusions and final pricing before your travel date.</p></section>
    </>}
  </>
}

function HotelSummary({ item }: { item: Hotel }) {
  return <>
    {item.exactLocation && <p className="hotel-exact-location"><MapPin size={16} aria-hidden="true" /> {hotelLocationLabel(item)}</p>}
    {item.registeredHotelId && <><p className="hotel-identifier">Hotel ID: {item.registeredHotelId}{item.totalRooms ? ` · ${item.totalRooms} rooms` : ' · Room count confirmed on enquiry'}</p><div className="hotel-card-rating"><ReviewStars rating={item.hotelAverageRating ?? 0} label={item.hotelAverageRating ? `${item.hotelAverageRating.toFixed(1)} out of 5 stars from ${item.hotelReviewCount} reviews` : 'No hotel ratings yet'} /><span>{item.hotelAverageRating ? `${item.hotelAverageRating.toFixed(1)} · ${item.hotelReviewCount} ${item.hotelReviewCount === 1 ? 'review' : 'reviews'}` : 'No ratings yet'}</span></div></>}
  </>
}

function HotelDetail({ item }: { item: Hotel }) {
  return <>
    {item.packageId && <Link className="text-link" to={`/tour-packages/${item.packageId}`}>{item.category} <ArrowUpRight size={16} /></Link>}
    <section className="detail-section"><Eyebrow>The stay</Eyebrow><h2>A softer place to land.</h2><p>{item.description}</p><div className="fact-list"><span><strong>Check-in</strong>{item.checkIn}</span><span><strong>Check-out</strong>{item.checkOut}</span><span><strong>Location</strong>{item.location}</span></div><MapLocationLink location={item} /></section>
    <section className="detail-section"><Eyebrow>Facilities</Eyebrow><h2>Make yourself at home.</h2><ul className="hotel-detail-features">{item.facilities.map((facility) => <li key={facility}><HotelFeature label={facility} /></li>)}</ul></section>
    <section className="detail-section"><Eyebrow>Highlights</Eyebrow><h2>What makes it special</h2><ul className="hotel-detail-features">{item.highlights.map((highlight) => <li key={highlight}><HotelFeature label={highlight} /></li>)}</ul></section>
    <section className="detail-section"><Eyebrow>Room types available</Eyebrow><h2>Find your kind of comfort.</h2><ul className="hotel-detail-features hotel-room-types-available">{item.roomRates ? item.roomRates.map((room) => <li key={room.roomType}><HotelFeature label={room.roomType === roomDetailsOnRequest ? 'Room details on request' : `${room.roomType} room · ${hotelRoomOccupancy(room.roomType)} people per room${room.price === 0 ? ' · Price on request' : ''}`} /></li>) : item.roomTypes.map((room) => <li key={hotelRoomTypeName(room)}><HotelFeature label={hotelRoomTypeName(room)} /></li>)}</ul><p className="privacy-note">{hotelRoomPriceOnRequest(item) ? 'Some room rates need a quote. ' : ''}Book Now to select a listed room or request details and pricing. Room rates, capacity, meals and availability are confirmed with AVELOF before booking.</p></section>
    <section className="detail-section"><Eyebrow>Nearby</Eyebrow><h2>Explore the neighbourhood</h2><p>Our local team can suggest nearby gardens, markets, walks and dining based on the season and your interests.</p></section>
  </>
}

function IncludedLists({ inclusions, exclusions, enhanced = false }: { inclusions: string[]; exclusions: string[]; enhanced?: boolean }) {
  return <section className={`detail-section${enhanced ? ' package-inclusions' : ''}`}><Eyebrow>Included in your request</Eyebrow><h2>Clear from the start.</h2><div className="include-grid"><div><h3>{enhanced && <ShieldCheck size={23} aria-hidden="true" />}Included</h3><ul className="detail-list">{inclusions.map((entry) => <li key={entry}>{enhanced && <CircleCheck size={18} aria-hidden="true" />}<span>{entry}</span></li>)}</ul></div><div><h3>{enhanced && <CircleMinus size={23} aria-hidden="true" />}Not included</h3><ul className="detail-list">{exclusions.map((entry) => <li key={entry}>{enhanced && <CircleMinus size={18} aria-hidden="true" />}<span>{entry}</span></li>)}</ul></div></div></section>
}

export { default as ReviewsPage } from './ReviewsPage'

export function AboutPage() {
  return <div className="about-page">
    <section className="about-welcome page-width"><div className="breadcrumb"><BackButton /><Link to="/">Home</Link><span>/</span><span>About & Contact</span></div><div className="about-welcome-grid"><div><Eyebrow>Rooted in Kashmir. Built around you.</Eyebrow><h1>Your Kashmir journey,<br /><em>with a local touch.</em></h1><p>We bring stays, local drivers and thoughtful itineraries together, so you can spend less time arranging and more time exploring.</p><div className="about-actions"><a className="button button-dark" href="#contact">Talk to our team <ArrowRight size={17} aria-hidden="true" /></a><Link className="button button-outline" to="/#custom-trip">Plan a trip <Route size={17} aria-hidden="true" /></Link></div><span className="about-location"><MapPin size={16} aria-hidden="true" />Based in Kashmir, India</span></div><figure><img src={providedDestinationPhotos.homeHero} alt="Aerial view of a river winding through a green Kashmir forest" /><figcaption>Your stay. Your journey. Your Kashmir experience.</figcaption></figure></div></section>
    <section className="about-story page-width" aria-labelledby="about-story-title"><div className="about-story-intro"><span className="about-story-mark"><MountainSnow size={30} aria-hidden="true" /></span><Eyebrow>Meet AVELOF</Eyebrow><h2 id="about-story-title">Kashmir is our home.<br />Your journey is personal.</h2><p>Local knowledge, thoughtful planning and a welcome that feels like Kashmir.</p></div><div className="about-story-content"><ul className="about-story-points" aria-label="What AVELOF brings to your trip"><li><MapPin size={20} aria-hidden="true" /><div><h3>Local Kashmir knowledge</h3><p>Destination and route suggestions from a locally rooted team.</p></div></li><li><Users size={20} aria-hidden="true" /><div><h3>A plan that fits you</h3><p>Trips for couples, families and groups, shaped around your dates, budget and pace.</p></div></li><li><Route size={20} aria-hidden="true" /><div><h3>Your journey, brought together</h3><p>Hotels, local drivers and sightseeing coordinated in one practical plan.</p></div></li></ul></div></section>
    <section className="about-services page-width" aria-labelledby="about-services-title"><Eyebrow>How we help</Eyebrow><h2 id="about-services-title">The details, brought together.</h2><div className="about-service-grid">{[
      { Icon: BedDouble, title: 'Stays that suit you', text: 'Hotels and Dal Lake houseboats across the valley, matched to your preferences and budget.', to: '/hotels', link: 'Explore stays' },
      { Icon: CarFront, title: 'Your own way around', text: 'Private vehicles and local drivers for transfers, sightseeing and multi-day journeys.', to: '/car-rentals', link: 'Find your cab' },
      { Icon: Route, title: 'A trip with your rhythm', text: 'Explore our Kashmir packages or customise a route around the places you want to see.', to: '/tour-packages', link: 'Explore packages' },
    ].map(({ Icon, title, text, to, link }) => <article key={title}><span className="about-service-icon"><Icon size={25} aria-hidden="true" /></span><h3>{title}</h3><p>{text}</p><Link className="text-link" to={to}>{link}<ArrowRight size={16} aria-hidden="true" /></Link></article>)}</div></section>
    <section className="about-care page-width" aria-labelledby="about-care-title"><div><Eyebrow>Our approach</Eyebrow><h2 id="about-care-title">More care.<br />Less guesswork.</h2><p>Your time and trust matter. We aim to make the details clear before you travel.</p></div><ul><li><UserRound size={22} aria-hidden="true" /><div><h3>A local conversation</h3><p>Speak with a team that helps you connect the places, stays and journeys.</p></div></li><li><ClipboardList size={22} aria-hidden="true" /><div><h3>Clear trip details</h3><p>Final prices, inclusions and availability are confirmed with you directly.</p></div></li><li><Sparkles size={22} aria-hidden="true" /><div><h3>Room for your preferences</h3><p>Share your travel style, group size and interests so we can suggest a suitable plan.</p></div></li></ul></section>
    <ContactSection />
  </div>
}

function ContactSection() {
  return <section className="contact-layout page-width" id="contact" aria-labelledby="contact-title"><div className="contact-details"><Eyebrow>Let’s talk Kashmir</Eyebrow><h2 id="contact-title">A real conversation,<br />with a local team.</h2><p>Have dates in mind, or just an idea? Choose how you’d like to get in touch.</p><div className="location-note"><MapPin size={16} aria-hidden="true" /><span>{business.destination}<br /><small>Local travel assistance across the valley</small></span></div></div><div className="about-contact-options"><a className="contact-method" href={createWhatsAppUrl('Hello AVELOF, I would like help planning my Kashmir journey.')} target="_blank" rel="noreferrer"><span><WhatsAppIcon /></span><div><small>WhatsApp</small><strong>Chat with our team</strong></div><ArrowUpRight aria-hidden="true" /></a><a className="contact-method" href={`tel:${business.phone.replace(/[^+\d]/g, '')}`}><span><Phone aria-hidden="true" /></span><div><small>Call us</small><strong>{business.phone}</strong></div><ArrowUpRight aria-hidden="true" /></a><a className="contact-method" href={`mailto:${business.email}`}><span><Mail aria-hidden="true" /></span><div><small>Email enquiries</small><strong>{business.email}</strong></div><ArrowUpRight aria-hidden="true" /></a><a className="contact-method" href={business.instagram} target="_blank" rel="noreferrer"><span><Compass aria-hidden="true" /></span><div><small>Instagram</small><strong>{business.instagramHandle}</strong></div><ArrowUpRight aria-hidden="true" /></a></div></section>
}

export function NotFoundPage() {
  const region = regionFromPath(useLocation().pathname)
  return <section className="not-found page-width"><div className="page-back-line"><BackButton /><Eyebrow>Lost in the valley?</Eyebrow></div><h1>We can’t find that page.</h1><p>The link may have changed, but there’s still plenty of {region} to explore.</p><Link className="button button-dark" to={regionHomePath(region)}>Back to AVELOF <ArrowRight size={16} /></Link></section>
}