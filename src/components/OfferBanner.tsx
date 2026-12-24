import { useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { ArrowRight, BedDouble, ChevronLeft, ChevronRight, Snowflake, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import { rentalCars } from '../data/catalog'
import { diwaliReferencePrice } from '../data/offers'
import { hotelCategoryLabel } from '../data/hotelRegistration'
import DiscountLabel from './DiscountLabel'
import { usePricing, useTourPackages } from '../services/pricingContext'
import { PricingNotice } from './PricingProvider'
import { useRegisteredHotels } from '../services/hotelService'
import { selectFeaturedHotels } from '../services/featuredHotels'
const startingCab = rentalCars.reduce((lowest, car) => car.price < lowest.price ? car : lowest)
const autoplayWindowMs = 21000
const swipePromptMs = 23000

interface BannerOffer {
  id: string
  title: string
  description: string
  image?: string
  price?: number
  originalPrice?: number
  discountPercent?: number
  priceLabel: string
  referenceLabel: string
  href: string
}
export default function OfferBanner() {
  const tourPackages = useTourPackages()
  const pricing = usePricing()
  const registered = useRegisteredHotels(true)
  const hotels = useMemo(() => selectFeaturedHotels(registered.hotels), [registered.hotels])
  const offers: BannerOffer[] = [
  ...tourPackages.filter((item) => !item.underDevelopment).map((item) => ({
    id: item.id,
    title: `${item.name} package`,
    description: `Kashmir escape · ${item.duration}`,
    image: item.image,
    price: item.price,
    originalPrice: item.originalPrice,
    discountPercent: item.discountPercent,
    priceLabel: 'per person',
    referenceLabel: 'Original price',
    href: `/tour-packages/${item.id}`,
  })),
  {
    id: 'cabs', title: 'Cabs', description: 'Transfers & sightseeing · Vehicle only',
    image: startingCab.image, price: startingCab.price, originalPrice: diwaliReferencePrice(startingCab.price),
    priceLabel: 'from / day', referenceLabel: 'Before offer', href: '/car-rentals',
  },
  ...hotels.map((hotel) => ({
    id: `hotels-${hotel.id}`, title: `Hotels · ${hotel.location}`,
    description: `${hotel.name} · ${hotelCategoryLabel(hotel.category)}`,
    image: hotel.image,
    priceLabel: 'Request our best price',
    referenceLabel: 'Original price', href: `/hotels/${hotel.id}`,
  })),
  ...(!hotels.length ? [{
    id: 'hotels', title: 'Hotels', description: 'Stays across Kashmir',
    priceLabel: '', referenceLabel: 'Original price', href: '/hotels',
  }] : []),
]

  const railRef = useRef<HTMLDivElement>(null)
  const [activeIndex, setActiveIndex] = useState(0)
  const activeOfferIndex = Math.min(activeIndex, offers.length - 1)
  const [reducedMotion, setReducedMotion] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [paused, setPaused] = useState(false)
  const [autoplayOn, setAutoplayOn] = useState(true)
  const [swipePrompt, setSwipePrompt] = useState(false)
  const userSwipedRef = useRef(false)

  useEffect(() => {
    const stopTimer = window.setTimeout(() => { if (!userSwipedRef.current) setAutoplayOn(false) }, autoplayWindowMs)
    const promptTimer = window.setTimeout(() => { if (!userSwipedRef.current) setSwipePrompt(true) }, swipePromptMs)
    return () => { window.clearTimeout(stopTimer); window.clearTimeout(promptTimer) }
  }, [])

  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => setReducedMotion(preference.matches)
    preference.addEventListener('change', update)
    return () => preference.removeEventListener('change', update)
  }, [])

  useEffect(() => {
    const rail = railRef.current
    if (reducedMotion || paused || !autoplayOn || !rail || offers.length < 2) return
    const timer = window.setInterval(() => {
      rail.scrollTo({ left: ((activeOfferIndex + 1) % offers.length) * rail.clientWidth, behavior: 'smooth' })
    }, 3000)
    return () => window.clearInterval(timer)
  }, [activeOfferIndex, autoplayOn, offers.length, paused, reducedMotion])

  function markUserSwipe() {
    userSwipedRef.current = true
    setSwipePrompt(false)
    setAutoplayOn(true)
  }

  function showOffer(index: number) {
    markUserSwipe()
    const rail = railRef.current
    if (!rail) return
    const next = (index + offers.length) % offers.length
    rail.scrollTo({ left: next * rail.clientWidth, behavior: reducedMotion ? 'instant' : 'smooth' })
  }

  if (pricing.loading || pricing.error || !pricing.settings) return <section className="offer-banner" aria-label="Travel offers"><PricingNotice /></section>
  return <section className="offer-banner" aria-label="Travel offers">
    <div className="offer-snow" aria-hidden="true">{Array.from({ length: 36 }, (_, index) => <span key={index} style={{
      left: `${(index * 37) % 100}%`,
      '--snow-size': `${6 + (index * 7 % 8) * .75}px`,
      '--snow-opacity': .85 + (index % 4) * .05,
      '--snow-blur': '0px',
      '--snow-drift': `${(index % 2 ? -1 : 1) * (12 + index * 7 % 32)}px`,
      '--snow-duration': `${4 + (index * 5 % 7) * .5}s`,
      '--snow-rotation': `${index * 47 % 360}deg`,
      '--snow-turn': `${index % 2 ? -90 : 90}deg`,
      '--snow-delay': `${-index * 2.7}s`,
    } as CSSProperties}><Snowflake size={12} strokeWidth={1.5} /></span>)}</div>
    <div className="offer-carousel" role="region" aria-roledescription="carousel" aria-label="Packages, cabs and hotels offers" onPointerEnter={() => setPaused(true)} onPointerLeave={() => setPaused(false)} onFocus={() => setPaused(true)} onBlur={() => setPaused(false)} onPointerDown={markUserSwipe}>
      <div className="offer-rail" ref={railRef} onWheel={markUserSwipe}
        onScroll={(event) => setActiveIndex(Math.round(event.currentTarget.scrollLeft / event.currentTarget.clientWidth))}
        onKeyDown={(event) => { if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') { event.preventDefault(); showOffer(activeOfferIndex + (event.key === 'ArrowRight' ? 1 : -1)) } }}>
        {offers.map((offer, index) => <article key={offer.id} className={`offer-tile${offer.id === 'cabs' ? ' offer-tile-cabs' : offer.id.startsWith('hotels-') ? ' offer-tile-hotel' : ''}`} role="group" aria-roledescription="slide" aria-label={`${index + 1} of ${offers.length}: ${offer.title}`}>
          <div className="offer-image-frame">{offer.image ? <img src={offer.image} alt="" /> : <BedDouble className="offer-hotel-icon" size={40} aria-hidden="true" />}</div>
          <div className="offer-tile-copy"><strong>{offer.title}</strong><span>{offer.description}</span>
            {offer.id === 'hotels' && <span role={registered.error ? 'alert' : 'status'}>{registered.loading ? 'Loading current hotel offers...' : registered.error || 'No approved stays are currently listed.'}{registered.error && <> <button className="text-link" type="button" onClick={registered.reload}>Retry hotel offer</button></>}</span>}
            {offer.price !== undefined && offer.originalPrice !== undefined && offer.originalPrice > offer.price && <span className="offer-reference-price">{offer.referenceLabel} <s>₹{offer.originalPrice.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</s>{offer.discountPercent === undefined ? <DiscountLabel price={offer.price} originalPrice={offer.originalPrice} /> : <span className="discount-label">{offer.discountPercent}% off</span>}</span>}
            <span className="offer-payable">{offer.price !== undefined && <b>₹{offer.price.toLocaleString('en-IN', { minimumFractionDigits: Number.isInteger(offer.price) ? 0 : 2, maximumFractionDigits: 2 })}</b>} {offer.priceLabel}</span>
          </div>
          <Link className="offer-explore" to={offer.href} tabIndex={activeOfferIndex === index ? 0 : -1} aria-label={`Explore ${offer.title}`}>Explore Now <ArrowRight size={14} /></Link>
        </article>)}
      </div>
      <div className="offer-controls">
        {offers.length > 1 && <button type="button" aria-label="Previous offer" onClick={() => showOffer(activeOfferIndex - 1)}><ChevronLeft size={18} aria-hidden="true" /></button>}
        {offers.map((offer, index) => <button key={offer.id} className={`offer-dot${index === activeOfferIndex ? ' is-active' : ''}`} type="button" title={offer.title} aria-label={`Show ${offer.title} offer`} aria-current={index === activeOfferIndex ? 'true' : undefined} onClick={() => showOffer(index)} />)}
        {offers.length > 1 && <button type="button" aria-label="Next offer" onClick={() => showOffer(activeOfferIndex + 1)}><ChevronRight size={18} aria-hidden="true" /></button>}
      </div>
      {swipePrompt && <div className="offer-swipe-prompt" role="status"><span>Swipe for more options</span><button type="button" aria-label="Dismiss swipe prompt" onClick={() => setSwipePrompt(false)}><X size={14} aria-hidden="true" /></button></div>}
    </div>
  </section>
}