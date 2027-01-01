import { business, itineraryContact } from '../config.ts'
import { kashmirPhotoGallery as gallery } from '../data/kashmirPhotoGallery.ts'
import { itineraryTerms } from '../data/itineraryTerms.ts'
import { itineraryMealChoice, itineraryPackageDetails, itineraryStays, selectedStayHotels, stayDisplayName, getPackagePricing, getActivityLabels, gondolaPhasePrices, itineraryPackageItems } from '../data/itineraryBuilder.ts'
import { synchronizeActivityGuests } from '../data/itineraryBuilder.ts'
import { itineraryRouteLegs } from '../data/itineraryRoutes.ts'
import { itineraryDraftSchema } from './itineraryBuilderSchema.ts'
import type { ItineraryDraft } from './itineraryBuilderSchema.ts'
import type { Hotel } from '../types.ts'
import { rentalCars, tourPackages } from '../data/catalog.ts'
import { itineraryPaymentSchema, itineraryUpiUrl, loadItineraryPayment } from './itineraryPayment.ts'
import type { ItineraryPayment } from './itineraryPayment.ts'
import qrcode from 'qrcode-generator'

const colors = {
  forest: [24, 73, 61], deep: [16, 49, 43], gold: [176, 128, 69], ink: [40, 54, 49],
  muted: [99, 112, 105], paper: [249, 248, 243], pale: [234, 241, 234],
  goldPale: [248, 244, 232], bluePale: [235, 242, 246], linkBlue: [0, 107, 179], goldText: [138, 96, 44],
  red: [157, 69, 53], blush: [250, 239, 234], white: [255, 255, 255], yellow: [222, 188, 123],
}
const ascii = (value: string) => value.normalize('NFKD').replace(/[·–—]/g, '-').replace(/[’‘]/g, "'").replace(/[^\x20-\x7e₹\n]/g, '')
const money = (value: number) => `₹ ${value.toLocaleString('en-IN')}`
const avelofLogo = '/app-icon-512.png'
const hdfcLogo = '/images/hdfc-bank.png'
const upiLogo = '/images/upi.png'
const desktopHomepageImage = '/images/itinerary-homepage-live.png'
const paymentAppLogos = ['/images/phonepe.png', '/images/google-pay.png', '/images/paytm.png']
const imageCache = new Map<string, Uint8Array>()
const fontCache = new Map<string, string>()
const gondolaAvailabilityUrl = 'https://etickets.jammukashmircablecar.com/Ticket/Login.aspx'

/** Builds the actual document used by both admin preview and download. */
export async function buildEditableItineraryPdf(input: ItineraryDraft, hotels: Hotel[], signal?: AbortSignal, payment?: ItineraryPayment) {
  const data = itineraryDraftSchema.parse(synchronizeActivityGuests(input))
  const itineraryPayment = payment ? itineraryPaymentSchema.parse(payment) : await loadItineraryPayment(signal)
  const packageDetails = itineraryPackageDetails(data)
  const isGondolaLine = (item: string) => item.startsWith('Gulmarg Gondola tickets')
  const gondolaIncluded = data.packageItems.some(item => item.id === 'gondola' && item.included)
  const inclusions = packageDetails.inclusions
  const exclusions = packageDetails.exclusions.filter(item => !isGondolaLine(item))
  const { mealPlan } = packageDetails
  const accommodationIncluded = data.packageItems.some(item => item.id === 'accommodation' && item.included)
  const cabIncluded = data.packageItems.some(item => item.id === 'private-cab' && item.included)
  const { jsPDF, GState } = await import('jspdf')
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', compress: true })
  const lightWatermarkRegions = new Map<number, { x: number; y: number; width: number; height: number }[]>()
  const pricePages = new Set<number>()
  await Promise.all(['Regular', 'Bold'].map(async style => {
    const path = `/hind-Hind-${style}.ttf`
    let font = fontCache.get(path)
    if (!font) {
      const response = await fetch(path, { signal })
      if (!response.ok) throw new Error(`Could not load itinerary font (${response.status}): ${path}`)
      const bytes = new Uint8Array(await response.arrayBuffer())
      let binary = ''
      for (const byte of bytes) binary += String.fromCharCode(byte)
      font = btoa(binary)
      fontCache.set(path, font)
    }
    pdf.addFileToVFS(`Hind-${style}.ttf`, font)
    pdf.addFont(`Hind-${style}.ttf`, 'hind', style.toLowerCase() === 'bold' ? 'bold' : 'normal')
  }))
  const { forest, deep, gold, goldText, ink, muted, paper, pale, goldPale, linkBlue, red, blush, white, yellow } = colors
  const stays = itineraryStays(data)
  const hotelGroups = stays.map(stay => ({ ...stay, hotels: selectedStayHotels(data, hotels, stay.location, stay.propertyType) }))
  const allStaysHaveExactNames = hotelGroups.length > 0 && hotelGroups.every(group => {
    const naming = data.hotelNames[group.key]
    return group.hotels.length > 0 || Boolean(naming && !naming.useCategory && naming.name.trim())
  })
  const hotelAvailabilityLine = allStaysHaveExactNames
    ? 'Based on availability, one of these exact hotels will be confirmed for each stay.'
    : "Choose exact hotel names for each stay; we'll confirm availability before booking."
  const vehicle = rentalCars.find(item => item.name === data.transport)!
  const comfortRoomImage = '/images/destinations/kashmir-room-inspiration-01.jpg'
  const paths = new Set([avelofLogo, hdfcLogo, upiLogo, desktopHomepageImage, ...paymentAppLogos, gallery.valleyRiver.image, vehicle.image, comfortRoomImage, ...data.days.map(day => day.image),
    ...hotelGroups.flatMap(group => group.hotels.map(hotel => data.hotelPhotos[hotel.id] ?? hotel.image))])
  await Promise.all([...paths].map(async path => {
    if (imageCache.has(path)) return
    const response = await fetch(path, { signal })
    if (!response.ok) throw new Error(`Could not load itinerary image (${response.status}): ${path}`)
    const bytes = new Uint8Array(await response.arrayBuffer())
    pdf.getImageProperties(bytes)
    if (imageCache.size > 200) imageCache.clear()
    imageCache.set(path, bytes)
  }))
  signal?.throwIfAborted()
  pdf.setProperties({ title: `${business.name} | ${data.guestName} | ${data.title}`, author: business.name, subject: 'Customizable travel itinerary; not a booking confirmation' })
  type TextOptions = { size?: number; color?: number[]; bold?: boolean; width?: number; serif?: boolean; align?: 'left' | 'center' | 'right' }
  function lines(value: string, width: number, size: number, bold = false, serif = false): string[] {
    pdf.setFont(value.includes('₹') ? 'hind' : serif ? 'times' : 'helvetica', bold ? 'bold' : 'normal')
    pdf.setFontSize(size)
    return pdf.splitTextToSize(ascii(value), width)
  }
  function text(value: string, x: number, y: number, options: TextOptions = {}) {
    const { size = 10, color = ink, bold = false, width, serif = false, align = 'left' } = options
    const rows = width ? lines(value, width, size, bold, serif) : [ascii(value)]
    pdf.setFont(value.includes('₹') ? 'hind' : serif ? 'times' : 'helvetica', bold ? 'bold' : 'normal')
    pdf.setFontSize(size)
    pdf.setTextColor(color[0], color[1], color[2])
    pdf.text(rows, x, y, { align, lineHeightFactor: 1.3 })
    return rows.length * size * 0.3528 * 1.3
  }
  function box(x: number, y: number, w: number, h: number, color: number[], radius = 0) {
    pdf.setFillColor(color[0], color[1], color[2])
    pdf.roundedRect(x, y, w, h, radius, radius, 'F')
  }
  function drawQr(value: string, x: number, y: number, size: number) {
    const qr = qrcode(0, 'M')
    qr.addData(value); qr.make()
    const moduleSize = size / (qr.getModuleCount() + 8)
    box(x, y, size, size, white)
    pdf.setFillColor(deep[0], deep[1], deep[2])
    for (let row = 0; row < qr.getModuleCount(); row++) for (let col = 0; col < qr.getModuleCount(); col++) {
      if (qr.isDark(row, col)) pdf.rect(x + (col + 4) * moduleSize, y + (row + 4) * moduleSize, moduleSize, moduleSize, 'F')
    }
  }
  function rule(x: number, y: number, width: number, color = gold) {
    pdf.setDrawColor(color[0], color[1], color[2]); pdf.setLineWidth(0.6); pdf.line(x, y, x + width, y)
  }
  function image(path: string, x: number, y: number, w: number, h: number) {
    const bytes = imageCache.get(path)
    if (!bytes) throw new Error(`Itinerary image is unavailable: ${path}`)
    const props = pdf.getImageProperties(bytes)
    const scale = Math.max(w / props.width, h / props.height)
    pdf.saveGraphicsState()
    pdf.rect(x, y, w, h, null); pdf.clip(); pdf.discardPath()
    pdf.addImage(bytes, props.fileType, x + (w - props.width * scale) / 2, y + (h - props.height * scale) / 2, props.width * scale, props.height * scale, path, 'FAST')
    pdf.restoreGraphicsState()
  }
  function link(label: string, url: string, x: number, y: number, width: number, color = white, size = 9) {
    pdf.setFont(label.includes('₹') ? 'hind' : 'helvetica', 'bold')
    pdf.setFontSize(size)
    const boxWidth = Math.min(width, pdf.getTextWidth(ascii(label)) + 4)
    const boxTop = y - size * 0.3528 * 0.8 - 1.5
    const boxHeight = size * 0.3528 + 3
    box(x - 2, boxTop, boxWidth, boxHeight, linkBlue, 1.5)
    text(label, x, y, { size, color, bold: true })
    pdf.link(x - 2, boxTop, boxWidth, boxHeight, { url })
  }
  function iconLink(kind: 'phone' | 'email' | 'website' | 'instagram', label: string, url: string, x: number, y: number, size: number, plainColor?: number[]) {
    pdf.setFont('helvetica', 'bold')
    pdf.setFontSize(size)
    const width = pdf.getTextWidth(ascii(label)) + 13
    const boxTop = y - size * 0.3528 * 0.8 - 1.5
    const boxHeight = size * 0.3528 + 3
    if (!plainColor) box(x, boxTop, width, boxHeight, linkBlue, 1.5)
    const centerY = y - size * 0.3528 * 0.36
    contactIcon(kind, x + 2.5, centerY - (kind === 'phone' ? 2.7 : 2), plainColor ?? white)
    text(label, x + 9, y, { size, color: plainColor ?? white, bold: true })
    if (plainColor) rule(x + 9, y + 1.2, width - 13, plainColor)
    pdf.link(x, boxTop, width, boxHeight, { url })
  }
  function button(label: string, url: string, x: number, y: number, width: number, height: number, size: number) {
    box(x, y, width, height, linkBlue, 1.5)
    text(label, x + width / 2, y + height / 2 + size * 0.127, { size, color: white, bold: true, align: 'center' })
    pdf.link(x, y, width, height, { url })
  }
  function page(kicker: string, title: string, subtitle: string, showLogo = true) {
    pdf.addPage(); box(0, 0, 210, 297, paper)
    if (showLogo) image(avelofLogo, 14, 7, 13, 13)
    text(business.name, showLogo ? 30 : 14, 18, { size: 17, bold: true, color: forest })
    text('BEYOND EXPECTATIONS', 196, 17, { size: 7.5, color: muted, align: 'right' })
    rule(14, 24, 182, pale)
    text(kicker, showLogo ? 21 : 14, 36, { size: 8, bold: true, color: gold })
    box(146, 27, 50, 6, white, 3)
    pdf.setDrawColor(gold[0], gold[1], gold[2]); pdf.setLineWidth(0.35); pdf.roundedRect(146, 27, 50, 6, 3, 3, 'S')
    pdf.setDrawColor(muted[0], muted[1], muted[2]); pdf.setLineWidth(0.35)
    pdf.circle(150, 30, 1); pdf.line(150.7, 30.7, 151.8, 31.8)
    text('www.avelof.in', 153.5, 31, { size: 7, bold: true, color: deep })
    pdf.link(146, 27, 50, 6, { url: business.website })
    text(title, 14, 49, { size: 26, serif: true, color: forest })
    text(subtitle, 14, 58, { size: 9, color: muted, width: 182 })
  }
  function check(x: number, y: number, excluded = false, color = excluded ? red : forest) {
    pdf.setDrawColor(color[0], color[1], color[2]); pdf.setLineWidth(0.65)
    if (excluded) { pdf.line(x, y, x + 2.4, y + 2.4); pdf.line(x + 2.4, y, x, y + 2.4) }
    else { pdf.line(x, y + 1.2, x + 1, y + 2.3); pdf.line(x + 1, y + 2.3, x + 3.2, y - 0.6) }
  }
  function iconBeside(label: string, x: number, baseline: number, fontSize: number, color = forest, size = 5) {
    serviceIcon(label, x, baseline - fontSize * 0.3528 * 0.36 - size / 2, color, size)
  }
  function serviceIcon(label: string, x: number, y: number, color = forest, size = 5) {
    const scale = size / 5
    const px = (value: number) => x + value * scale
    const py = (value: number) => y + value * scale
    const kind = label.toLowerCase()
    pdf.saveGraphicsState()
    pdf.setDrawColor(color[0], color[1], color[2])
    pdf.setLineWidth(0.4 * Math.max(1, scale * 0.7))
    if (kind.includes('support')) {
      pdf.ellipse(px(2.5), py(2.4), 2 * scale, 2 * scale)
      pdf.line(px(0.5), py(2.3), px(0.5), py(4))
      pdf.line(px(4.5), py(2.3), px(4.5), py(4))
      pdf.line(px(4.5), py(4), px(3.2), py(4.7))
    } else if (kind.includes('safety')) {
      pdf.lines([[2, 0.8], [-0.3, 2.4], [-1.7, 1.2], [-1.7, -1.2], [-0.3, -2.4], [2, -0.8]], px(2.5), py(0.3), [scale, scale], 'S', true)
      pdf.line(px(1.5), py(2.5), px(2.2), py(3.2))
      pdf.line(px(2.2), py(3.2), px(3.5), py(1.8))
    } else if (kind.includes('package')) {
      pdf.roundedRect(px(0.5), py(1.3), 4 * scale, 3.4 * scale, 0.3 * scale, 0.3 * scale)
      pdf.line(px(1.7), py(1.3), px(1.7), py(0.4))
      pdf.line(px(1.7), py(0.4), px(3.3), py(0.4))
      pdf.line(px(3.3), py(0.4), px(3.3), py(1.3))
    } else if (kind.includes('gondola')) {
      pdf.line(px(0), py(0.7), px(5), py(0.7))
      pdf.line(px(2.5), py(0.7), px(2.5), py(1.7))
      pdf.roundedRect(px(1), py(1.7), 3 * scale, 2.2 * scale, 0.3 * scale, 0.3 * scale)
      pdf.line(px(1.5), py(4.2), px(3.5), py(4.2))
    } else if (kind.includes('shikara') || kind.includes('boat')) {
      pdf.line(px(0.4), py(2.8), px(4.6), py(2.8))
      pdf.line(px(0.4), py(2.8), px(1.2), py(4))
      pdf.line(px(1.2), py(4), px(3.8), py(4))
      pdf.line(px(3.8), py(4), px(4.6), py(2.8))
      pdf.line(px(2.5), py(0.7), px(2.5), py(2.8))
      pdf.line(px(1.3), py(4.7), px(3.8), py(4.7))
    } else if (/breakfast|dinner|lunch|meal/.test(kind)) {
      pdf.circle(px(2.5), py(2.7), 1.7 * scale)
      pdf.circle(px(2.5), py(2.7), 0.9 * scale)
      pdf.line(px(0.1), py(0.5), px(0.1), py(4.8))
      pdf.line(px(0.65), py(0.5), px(0.65), py(1.9))
      pdf.line(px(1.2), py(0.5), px(1.2), py(1.9))
      pdf.line(px(0.1), py(1.9), px(1.2), py(1.9))
      pdf.line(px(4.8), py(0.5), px(4.8), py(4.8))
      pdf.ellipse(px(4.8), py(1.2), 0.45 * scale, 0.7 * scale)
    } else if (/hotel|accommodation|stay/.test(kind)) {
      pdf.line(px(0.3), py(2), px(2.5), py(0.3))
      pdf.line(px(2.5), py(0.3), px(4.7), py(2))
      pdf.rect(px(0.8), py(2), 3.4 * scale, 2.8 * scale)
      pdf.rect(px(2), py(3.2), 1.2 * scale, 1.6 * scale)
      pdf.rect(px(1.2), py(2.5), 0.6 * scale, 0.6 * scale)
      pdf.rect(px(3.2), py(2.5), 0.6 * scale, 0.6 * scale)
    } else if (/distance|lake|route/.test(kind)) {
      pdf.circle(px(2.5), py(2.2), 1.8 * scale)
      pdf.line(px(2.5), py(0.5), px(2.5), py(3.9))
      pdf.line(px(1.2), py(2.2), px(3.8), py(2.2))
      pdf.line(px(2.5), py(3.9), px(1.3), py(4.8))
      pdf.line(px(2.5), py(3.9), px(3.7), py(4.8))
    } else if (/time|clock|driving/.test(kind)) {
      pdf.circle(px(2.5), py(2.5), 2 * scale)
      pdf.line(px(2.5), py(2.5), px(2.5), py(1.2))
      pdf.line(px(2.5), py(2.5), px(3.7), py(3.2))
    } else if (/mobile|network|signal/.test(kind)) {
      pdf.line(px(0.5), py(4.5), px(0.5), py(3.5))
      pdf.line(px(1.7), py(4.5), px(1.7), py(2.7))
      pdf.line(px(2.9), py(4.5), px(2.9), py(1.8))
      pdf.line(px(4.1), py(4.5), px(4.1), py(0.8))
      pdf.line(px(0), py(4.8), px(4.7), py(4.8))
    } else if (/cash|money|payment/.test(kind)) {
      pdf.roundedRect(px(0.3), py(0.8), 4.4 * scale, 3.4 * scale, 0.4 * scale, 0.4 * scale)
      pdf.circle(px(2.5), py(2.5), 1 * scale)
      pdf.line(px(0.8), py(1.4), px(1.5), py(1.4))
      pdf.line(px(3.5), py(3.5), px(4.2), py(3.5))
    } else if (/winter|clothing|boots|jacket|sweater/.test(kind)) {
      pdf.line(px(2.5), py(0.2), px(2.5), py(4.8))
      pdf.line(px(0.5), py(1.1), px(4.5), py(4.1))
      pdf.line(px(0.5), py(4.1), px(4.5), py(1.1))
      pdf.line(px(1.5), py(0.5), px(2.5), py(1.3))
      pdf.line(px(3.5), py(0.5), px(2.5), py(1.3))
      pdf.line(px(1.5), py(4.5), px(2.5), py(3.7))
      pdf.line(px(3.5), py(4.5), px(2.5), py(3.7))
    } else if (/flight|insurance|airline/.test(kind)) {
      pdf.line(px(0.4), py(2.8), px(4.6), py(2.8))
      pdf.line(px(2), py(2.8), px(1), py(0.8))
      pdf.line(px(2), py(2.8), px(1), py(4.6))
      pdf.line(px(3.7), py(2.8), px(4.6), py(1.7))
      pdf.line(px(3.7), py(2.8), px(4.6), py(3.9))
    } else if (/cab|vehicle|transport|pickup|drop|sightseeing|chain/.test(kind)) {
      pdf.roundedRect(px(0.3), py(2.1), 4.4 * scale, 1.5 * scale, 0.3 * scale, 0.3 * scale)
      pdf.line(px(1), py(2.1), px(1.8), py(0.9))
      pdf.line(px(1.8), py(0.9), px(3.3), py(0.9))
      pdf.line(px(3.3), py(0.9), px(4.1), py(2.1))
      pdf.setFillColor(color[0], color[1], color[2])
      pdf.circle(px(1.3), py(3.6), 0.8 * scale, 'F')
      pdf.circle(px(3.7), py(3.6), 0.8 * scale, 'F')
    } else {
      pdf.rect(px(0.7), py(0.2), 3.6 * scale, 4.6 * scale)
      pdf.line(px(1.4), py(1.6), px(3.6), py(1.6))
      pdf.line(px(1.4), py(2.5), px(3.6), py(2.5))
      pdf.line(px(1.4), py(3.4), px(3.2), py(3.4))
    }
    pdf.restoreGraphicsState()
  }
  function paymentIcon(kind: 'person' | 'id' | 'bank' | 'scan' | 'payment', x: number, baseline: number) {
    const y = baseline - 4.1
    pdf.saveGraphicsState()
    pdf.setDrawColor(forest[0], forest[1], forest[2])
    pdf.setLineWidth(0.35)
    if (kind === 'person') {
      pdf.circle(x + 2.5, y + 1.5, 1.2)
      pdf.ellipse(x + 2.5, y + 4.7, 2, 1.4)
    } else if (kind === 'bank') {
      pdf.lines([[2.5, -1.6], [2.5, 1.6], [-5, 0]], x, y + 2)
      pdf.line(x + 0.6, y + 5.2, x + 4.4, y + 5.2)
      pdf.line(x + 1.3, y + 2.3, x + 1.3, y + 5)
      pdf.line(x + 3.7, y + 2.3, x + 3.7, y + 5)
    } else if (kind === 'scan') {
      pdf.lines([[0, -1.5], [1.5, 0]], x, y + 1.5)
      pdf.lines([[1.5, 0], [0, 1.5]], x + 3.5, y)
      pdf.lines([[0, 1.5], [1.5, 0]], x, y + 3.5)
      pdf.lines([[1.5, 0], [0, -1.5]], x + 3.5, y + 5)
      pdf.line(x + 1, y + 2.5, x + 4, y + 2.5)
    } else {
      pdf.roundedRect(x, y, 5, 4.5, 0.5, 0.5)
      if (kind === 'id') {
        pdf.circle(x + 1.5, y + 1.5, 0.5)
        pdf.line(x + 2.7, y + 1.5, x + 4.1, y + 1.5)
        pdf.line(x + 1, y + 3, x + 4.1, y + 3)
      } else {
        pdf.line(x, y + 1.5, x + 5, y + 1.5)
        pdf.line(x + 0.8, y + 3.4, x + 2.3, y + 3.4)
      }
    }
    pdf.restoreGraphicsState()
  }
  const nights = data.days.length - 1
  const roomCounts = new Map<string, number>()
  data.roomTypes.forEach((type, index) => {
    const label = type === 'Double' && data.roomExtraBeds[index] ? 'Double + extra bed' : type
    roomCounts.set(label, (roomCounts.get(label) ?? 0) + 1)
  })
  const roomArrangement = [...roomCounts].map(([label, count]) => `${count} ${label}`).join(', ')
  const roomSummary = data.roomsPerNight !== null
    ? `${data.roomsPerNight} ${data.roomsPerNight === 1 ? 'ROOM' : 'ROOMS'} PER NIGHT / ${roomArrangement.toUpperCase()}`
    : ''
  box(0, 0, 210, 297, paper)
  box(0, 0, 210, 35, deep)
  image(avelofLogo, 14, 7.5, 20, 20)
  text(business.name, 38, 19, { size: 24, bold: true, color: white })
  text('BEYOND EXPECTATIONS', 38, 26, { size: 8, bold: true, color: yellow })
  box(126, 24.5, 82, 8, white, 3.5)
  pdf.setDrawColor(gold[0], gold[1], gold[2]); pdf.setLineWidth(0.35); pdf.roundedRect(126, 24.5, 82, 8, 3.5, 3.5, 'S')
  pdf.setDrawColor(muted[0], muted[1], muted[2]); pdf.setLineWidth(0.35)
  pdf.circle(131, 27.5, 1)
  pdf.line(131.7, 28.2, 132.8, 29.3)
  text('www.avelof.in', 135, 29.5, { size: 8.2, bold: true, color: deep })
  box(0, 35, 105, 64, pale)
  box(14, 38, 84, 19, white, 1.5)
  pdf.setDrawColor(gold[0], gold[1], gold[2]); pdf.setLineWidth(0.35); pdf.roundedRect(14, 38, 84, 19, 1.5, 1.5, 'S')
  text('Truth Trust Transparency', 18, 45.5, { size: 12, bold: true, color: forest, width: 76 })
  text('Born in Kashmir, rooted in Kashmir', 18, 52.5, { size: 10, bold: true, color: deep, width: 76 })
  box(14, 60, 84, 16, white, 1.5)
  pdf.setDrawColor(gold[0], gold[1], gold[2]); pdf.setLineWidth(0.35); pdf.roundedRect(14, 60, 84, 16, 1.5, 1.5, 'S')
  text('YOUR KASHMIR EXPERIENCE', 18, 65.5, { size: 7.5, bold: true, color: deep })
  let titleSize = 14
  while (lines(data.title, 76, titleSize, true).length > 1 && titleSize > 5) titleSize -= 0.5
  text(data.title, 18, 72.5, { size: titleSize, bold: true, color: forest, width: 76 })
  const chip = (x: number, y: number) => {
    box(x, y, 42, 7, white, 1)
    pdf.setDrawColor(gold[0], gold[1], gold[2]); pdf.setLineWidth(0.35); pdf.roundedRect(x, y, 42, 7, 1, 1, 'S')
  }
  chip(14, 78)
  text(data.tier.toUpperCase(), 17, 83, { size: 7.5, bold: true, color: deep })
  chip(56, 78)
  text(`${data.days.length} DAYS / ${nights} ${nights === 1 ? 'NIGHT' : 'NIGHTS'}`, 59, 83, { size: 7.5, bold: true, color: deep })
  chip(14, 88)
  text(`${data.travellers} ${data.travellers === 1 ? 'GUEST' : 'GUESTS'}`, 17, 93, { size: 7.5, bold: true, color: deep })
  if (data.roomsPerNight !== null) {
    chip(56, 88)
    text(`${data.roomsPerNight} ${data.roomsPerNight === 1 ? 'ROOM' : 'ROOMS'} PER NIGHT`, 59, 93, { size: 7.5, bold: true, color: deep })
  }
  box(105, 35, 105, 64, paper, 1.2)
  pdf.setDrawColor(gold[0], gold[1], gold[2]); pdf.setLineWidth(0.45); pdf.roundedRect(105, 35, 105, 64, 1.2, 1.2, 'S')
  image(desktopHomepageImage, 106, 36, 103, 62)
  box(0, 99, 210, 198, white)
  box(14, 105, 96, 17, forest, 2)
  pdf.setDrawColor(gold[0], gold[1], gold[2]); pdf.setLineWidth(0.35); pdf.roundedRect(14, 105, 96, 17, 2, 2, 'S')
  text('PREPARED ESPECIALLY FOR', 18, 110.5, { size: 7.5, bold: true, color: gold })
  let guestSize = 16
  while (lines(data.guestName, 88, guestSize, false, true).length > 1 && guestSize > 8) guestSize -= 0.5
  text(data.guestName, 18, 118.5, { size: guestSize, serif: true, color: white, width: 88 })
  const payTiles: [string, string][] = [[`${data.advancePercent}%`, 'ADVANCE TO BOOK'], [`${100 - data.advancePercent}%`, 'AFTER THE TRIP']]
  payTiles.forEach(([figure, label], index) => {
    const x = 117 + index * 40
    box(x, 106, 38.5, 16, goldPale, 2)
    pdf.setDrawColor(gold[0], gold[1], gold[2]); pdf.setLineWidth(0.35); pdf.roundedRect(x, 106, 38.5, 16, 2, 2, 'S')
    text(figure, x + 19.25, 115.5, { size: 14, bold: true, color: forest, align: 'center' })
    text(label, x + 19.25, 120.5, { size: 6.5, bold: true, color: goldText, align: 'center' })
  })
  box(14, 166, 182, 108, white, 2)
  pdf.setDrawColor(gold[0], gold[1], gold[2]); pdf.setLineWidth(0.35); pdf.roundedRect(14, 166, 182, 108, 2, 2, 'S')
  pdf.link(14, 166, 182, 108, { url: business.website })
  text('YOUR ROUTE', 18, 173, { size: 15, bold: true, color: forest })
  text(`${data.arrivalLocation} to ${data.days[data.days.length - 1].destination}`, 18, 179, { size: 9, color: muted })
  const slot = 182 / (Math.max(5, data.days.length) + 1)
  const labelSize = Math.min(11, slot / 2.4)
  const nodeX = (column: number) => 14 + slot * (column + 0.5)
  const rise = Math.min(12, 52 / Math.max(1, data.days.length))
  const nodeY = (column: number) => 236 - rise * column
  const endOf = (index: number) => data.days[index].overnight || data.days[index].destination
  const curvePoint = (x0: number, y0: number, x1: number, y1: number, lift: number, t: number): [number, number] =>
    [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t - 4 * lift * t * (1 - t)]
  const drawCurve = (x0: number, y0: number, x1: number, y1: number, lift: number) => {
    let [px, py] = curvePoint(x0, y0, x1, y1, lift, 0)
    for (let step = 1; step <= 16; step++) {
      const [qx, qy] = curvePoint(x0, y0, x1, y1, lift, step / 16)
      pdf.line(px, py, qx, qy)
      px = qx; py = qy
    }
  }
  const carAt = (x: number, y: number) => {
    box(x - 2.7, y - 2.7, 5.4, 5.4, white, 1)
    serviceIcon('vehicle', x - 2.25, y - 2.25, forest, 4.5)
  }
  const arrowAt = (x: number, y: number, dir: 1 | -1) => {
    pdf.line(x - 1.3 * dir, y - 1.1, x, y)
    pdf.line(x - 1.3 * dir, y + 1.1, x, y)
  }
  pdf.setDrawColor(forest[0], forest[1], forest[2]); pdf.setLineWidth(0.8)
  data.days.forEach((day, index) => {
    const start = index ? endOf(index - 1) : data.arrivalLocation
    const end = endOf(index)
    const x0 = nodeX(index), x1 = nodeX(index + 1), y0 = nodeY(index), y1 = nodeY(index + 1)
    const direct = day.destination === end
    const lift = direct ? 3 : 14
    drawCurve(x0, y0, x1, y1, lift)
    const [mx, my] = curvePoint(x0, y0, x1, y1, lift, 0.5)
    if (direct) {
      if (start !== end) carAt(mx, my)
      const [ax, ay] = curvePoint(x0, y0, x1, y1, lift, 0.9)
      arrowAt(ax, ay, 1)
      text(`DAY ${index + 1}`, mx, my - 3.5, { size: 9, bold: true, color: goldText, align: 'center' })
      return
    }
    box(mx - 6.5, my - 2.2, 13, 4.4, white, 0)
    text(`DAY ${index + 1}`, mx, my + 1, { size: 9, bold: true, color: goldText, align: 'center' })
    const [ax, ay] = curvePoint(x0, y0, x1, y1, lift, 0.8)
    arrowAt(ax, ay, 1)
  })
  box(nodeX(0) - 3.5, nodeY(0) - 3.5, 7, 7, gold, 3.5)
  text(data.arrivalLocation, nodeX(0), nodeY(0) + 9, { size: 10, bold: true, color: forest, align: 'center' })
  text('ARRIVAL', nodeX(0), nodeY(0) + 15.5, { size: 8, bold: true, color: goldText, align: 'center' })
  data.days.forEach((day, index) => {
    const x = nodeX(index + 1), y = nodeY(index + 1)
    const end = endOf(index)
    if (day.destination !== end) {
      const my = (nodeY(index) + y) / 2 - 14
      text(day.destination, (nodeX(index) + x) / 2, my - 4.5, { size: 10, bold: true, color: forest, align: 'center' })
    }
    if (!day.overnight) {
      text(end, x, y + 9, { size: 10, bold: true, color: forest, align: 'center' })
      text('DEPARTURE', x, y + 15.5, { size: 8.5, bold: true, color: goldText, align: 'center' })
      return
    }
    box(x - 3.5, y - 3.5, 7, 7, forest, 3.5)
    serviceIcon('hotel', x - 2.75, y - 2.75, white, 5.5)
    text(end, x, y + 9, { size: labelSize, bold: true, color: forest, align: 'center' })
    text(`NIGHT ${index + 1}`, x, y + 15.5, { size: 8.5, bold: true, color: goldText, align: 'center' })
  })
  const packageName = tourPackages.find(trip => trip.id === data.tier)!.name
  const tiles: [string, string, string][] = [
    [Object.keys(data.hotelTiers ?? {}).length ? 'DEFAULT HOTEL CATEGORY' : 'HOTEL CATEGORY', accommodationIncluded ? `${packageName} hotels` : 'Accommodation not included', 'hotel'],
    ['EXACT HOTEL NAMES', accommodationIncluded ? 'Confirmed before booking' : 'Not included', 'hotel'],
    ['MEAL PLAN', mealPlan, 'meal'],
    ['SELECTED VEHICLE', `${data.transport}${cabIncluded ? '' : ' (not included)'}`, 'vehicle'],
  ]
  const valueSize = Math.min(...tiles.map(([, value]) => {
    let size = 9
    while (size > 7 && lines(value, 36.5, size, true).length > 1) size -= 0.5
    return size
  }))
  tiles.forEach(([label, value, icon], index) => {
    const x = 14 + index * 46.5
    box(x, 137, 42.5, 16, goldPale, 2)
    pdf.setDrawColor(gold[0], gold[1], gold[2]); pdf.setLineWidth(0.35); pdf.roundedRect(x, 137, 42.5, 16, 2, 2, 'S')
    iconBeside(icon, x + 3, 141.5, 7.2, forest, 5.5)
    text(label, x + 10, 141.5, { size: 7.2, bold: true, color: forest, width: 30 })
    text(value, x + 3, 148, { size: valueSize, bold: true, color: forest, width: 36.5 })
  })
  const customizeLabel = 'Customise your trip >'
  pdf.setFont('helvetica', 'bold'); pdf.setFontSize(9)
  const customizeWidth = pdf.getTextWidth(customizeLabel)
  const buttonWidth = customizeWidth + 10
  text('Want a different plan? Customise your trip from the website.', 190, 256, { size: 8, bold: true, color: forest, align: 'right' })
  box(190 - buttonWidth, 258.5, buttonWidth, 9, linkBlue, 2)
  link(customizeLabel, `${business.website}/#custom-trip`, 190 - buttonWidth + 5, 264.5, customizeWidth, white, 9)

  page('AVELOF PROMISES', 'Why choose AVELOF?', 'Travel with clarity.')
  const promises: [string, string, string, boolean][] = [
    ['AVELOF is born in Kashmir, rooted in Kashmir', 'Local knowledge, built by people who call the valley home.', 'package', true],
    ['No hidden charges', 'From AVELOF, for everyone: inclusions and exclusions explained before you decide.', 'payment', false],
    ['24/7 AVELOF support', 'A reachable local team for everyone, before and during your journey.', 'support', false],
    ['Your safety comes first', 'Routes, weather and activities are checked with care.', 'safety', false],
    [`${data.advancePercent}% advance`, `${100 - data.advancePercent}% after the trip; payment terms stay visible.`, 'payment', false],
    ['Exact hotel names before you book', 'Check the property and amenities before confirming your stay.', 'hotel', true],
  ]
  let row = 0
  let col = 0
  promises.forEach(([heading, detail, icon, full]) => {
    if (full && col !== 0) { row++; col = 0 }
    const x = full ? 14 : 14 + col * 94
    const y = 70 + row * 46
    const width = full ? 182 : 88
    box(x, y, width, 38, forest, 2)
    box(x, y, width, 1.2, gold)
    box(x + 6, y + 11, 16, 16, gold, 8)
    serviceIcon(icon, x + 14 - 4.5, y + 19 - 4.5, forest, 9)
    text(heading, x + 30, y + 14, { size: 11.5, bold: true, color: yellow, width: width - 38 })
    text(detail, x + 30, y + 20.5, { size: 8.5, color: white, width: width - 38 })
    if (full) row++
    else if (++col === 2) { col = 0; row++ }
  })
  text('Your itinerary, your choices. We confirm availability and final details with you before booking.', 14, 256, { size: 9, width: 182, color: forest })

  const routeStripHeight = 22
  const routeStrip = (legs: ReturnType<typeof itineraryRouteLegs>, x: number, top: number) => {
    const stops = [legs[0].from, ...legs.map(leg => leg.to)]
    const places = stops.filter((stop, i) => stops.indexOf(stop) === i)
    const spacing = places.length > 1 ? 83 / (places.length - 1) : 0
    const xOf = (stop: string) => x + 6 + places.indexOf(stop) * spacing
    const upper = top + 8, lower = top + 14
    pdf.setDrawColor(forest[0], forest[1], forest[2]); pdf.setLineWidth(0.6)
    legs.forEach((leg, i) => {
      const from = xOf(stops[i]), to = xOf(leg.to)
      const returns = stops.slice(0, i + 1).includes(leg.to)
      const y = returns ? lower : upper
      const dir = to >= from ? 1 : -1
      const mx = (from + to) / 2
      if (returns) pdf.line(from, upper, from, lower)
      pdf.line(from, y, to, y)
      box(mx - 3.2, y - 3.2, 6.4, 6.4, white, 1.5)
      serviceIcon('vehicle', mx - 2.25, y - 2.25, forest, 4.5)
      arrowAt((mx + dir * 3.2 + to - dir * 1.8) / 2, y, dir)
      const summary = leg.estimate ? `${leg.estimate.distance} | ${leg.estimate.time}` : 'distance and time tbc'
      text(ascii(summary), mx, top + 3, { size: 6.2, color: forest, width: 42, align: 'center' })
    })
    places.forEach((place, i) => {
      const px = xOf(place)
      box(px - 1.8, upper - 1.8, 3.6, 3.6, i ? gold : forest, 1.8)
      text(ascii(place), px, top + 19.5, { size: 6.8, bold: true, color: forest, width: 30, align: 'center' })
    })
    return routeStripHeight
  }
  let y = 0
  let cardOnPage = 0
  let journeyPage = 0
  for (const [index, day] of data.days.entries()) {
    const titleHeight = lines(day.title, 95, 13, false, true).length * 13 * 0.3528 * 1.3
    const start = index === 0 ? data.arrivalLocation : data.days[index - 1].overnight
    const routeDetails = itineraryRouteLegs(start, day.destination, day.overnight, 'Travel')
    const routeHeight = routeDetails.length ? routeStripHeight : 0
    const showDetail = !routeDetails.length || index === data.days.length - 1
    const cardBullets = routeDetails.length ? day.bullets.slice(0, 3) : day.bullets
    const detailHeight = showDetail ? lines(day.detail, 95, 9).length * 9 * 0.3528 * 1.3 : 0
    const bulletHeights = cardBullets.map(point => lines(`- ${point}`, 95, 8.5).length * 8.5 * 0.3528 * 1.3)
    const roomLabel = day.overnight && accommodationIncluded && data.roomsPerNight !== null ? `ROOMS / ${roomSummary}` : ''
    const overnightLabel = day.overnight ? `OVERNIGHT / ${day.overnight} / ${stayDisplayName(data, day.overnight, day.overnightType)}` : 'DEPARTURE / NO OVERNIGHT STAY'
    const overnightRows = lines(overnightLabel, 88, 8.3, true).length
    const roomRows = roomLabel ? lines(roomLabel, 88, 8, true).length : 0
    const overnightLineHeight = 8.3 * 0.3528 * 1.3
    const cardHeight = Math.max(55, 11 + titleHeight + 1 + routeHeight + detailHeight + 1 + bulletHeights.reduce((a, b) => a + b, 0) + (overnightRows + roomRows) * overnightLineHeight + 2)
    if (cardHeight > 196) throw new Error(`Day ${index + 1} has too much text for one page. Shorten its description or highlights.`)
    if (!cardOnPage || cardOnPage === 3 || y + cardHeight > 261) {
      page('YOUR DAY-BY-DAY JOURNEY', 'Detailed itinerary.', 'A journey built around your chosen places.')
      if (!journeyPage) journeyPage = pdf.getNumberOfPages()
      text('Driving estimates vary with route, traffic and weather; sightseeing and stops are extra time. Activities and entry fees are extra unless included.', 14, 267, { size: 7, width: 182, color: muted })
      y = 69; cardOnPage = 0
    }
    const photoX = cardOnPage === 1 ? 14 : 121
    const textX = cardOnPage === 1 ? 95 : 19
    const photoHeight = Math.min(48, cardHeight)
    const photoY = y + (cardHeight - photoHeight) / 2
    box(14, y, 182, cardHeight, white)
    image(day.image, photoX, photoY, 75, photoHeight)
    if (['Jammu', 'Katra', 'Patnitop', 'Shiv Khori'].includes(day.destination)) {
      box(photoX, photoY + photoHeight - 7, 75, 7, deep)
      text('ILLUSTRATIVE KASHMIR SCENERY', photoX + 3, photoY + photoHeight - 2.3, { size: 6, bold: true, color: white })
    }
    box(photoX + 4, photoY + 4, 16, 13, deep)
    text(String(index + 1).padStart(2, '0'), photoX + 12, photoY + 13, { size: 17, serif: true, color: white, align: 'center' })
    text(`DAY ${String(index + 1).padStart(2, '0')}`, textX, y + 6, { size: 8, bold: true, color: gold })
    let cursor = y + 11
    cursor += text(day.title, textX, cursor, { size: 13, serif: true, color: forest, width: 95 }) + 1
    if (routeDetails.length) cursor += routeStrip(routeDetails, textX, cursor) + 1
    if (showDetail) cursor += text(day.detail, textX, cursor, { size: 9, width: 95, color: deep }) + 1
    for (const point of cardBullets) cursor += text(`- ${point}`, textX, cursor, { size: 8.5, width: 95 })
    let bottomCursor = y + cardHeight - 3
    if (roomLabel) {
      text(roomLabel, textX + 7, bottomCursor, { size: 8, bold: true, color: forest, width: 88 })
      bottomCursor -= roomRows * overnightLineHeight
    }
    const overnightBaseline = bottomCursor - (overnightRows - 1) * overnightLineHeight
    iconBeside('hotel', textX, overnightBaseline, 8.3, forest, 4)
    text(overnightLabel, textX + 7, overnightBaseline, { size: 8.3, bold: true, color: forest, width: 88 })
    y += cardHeight + 3; cardOnPage++
  }
  y = 300
  for (const group of hotelGroups) {
    const rooms = accommodationIncluded && data.roomsPerNight !== null ? ` / ${roomSummary}` : ''
    const heading = `${group.key.toUpperCase()} / ${group.nights} ${group.nights === 1 ? 'NIGHT' : 'NIGHTS'}${rooms} / ONE OPTION`
    const headingHeight = lines(heading, 182, 9, true).length * 4.2 + 3
    const nameHeight = Math.max(0, ...group.hotels.map(hotel => lines(hotel.name, 52, 12, false, true).length * 5.51))
    const stayLabel = stayDisplayName(data, group.location, group.propertyType)
    const hotelNaming = data.hotelNames[group.key]
    const hasExactName = Boolean(hotelNaming && !hotelNaming.useCategory && hotelNaming.name.trim())
    const stayLabelHeight = lines(stayLabel, 170, 17, false, true).length * 7.8
    const height = group.hotels.length ? headingHeight + 30 + 3 + nameHeight + 18 : headingHeight + stayLabelHeight + 38
    if (y + height > 266) {
      page('YOUR HOTEL STAYS', accommodationIncluded ? 'Exact hotel stays.' : 'Optional hotel stays.', accommodationIncluded ? hotelAvailabilityLine : 'Accommodation is excluded from this quote. These stays are suggestions only.')
      if (!accommodationIncluded) text('Contact AVELOF to add accommodation.', 14, 65, { size: 9, color: muted })
      y = 74
    }
    const top = y
    text(heading, 14, top, { size: 9, bold: true, width: 182, color: gold })
    if (!group.hotels.length) {
      box(14, top + headingHeight, 182, height - headingHeight, pale)
      text(stayLabel, 20, top + headingHeight + 11, { size: 17, serif: true, color: forest, width: 170 })
      text(hasExactName ? 'Exact property requested.' : 'Choose a specific property or enter its exact name.', 20, top + headingHeight + stayLabelHeight + 15, { size: 9, color: muted, width: 170 })
      if (group.propertyType !== 'Houseboat') {
        button('Click here to check hotels & amenities >', `${business.website}/hotels`, 20, top + headingHeight + stayLabelHeight + 22, 105, 9, 8.5)
        pdf.link(14, top + headingHeight, 182, height - headingHeight, { url: `${business.website}/hotels` })
      }
    }
    group.hotels.forEach((hotel, i) => {
      const x = 14 + i * 62
      const photoY = top + headingHeight
      box(x, photoY, 58, height - headingHeight, white)
      image(data.hotelPhotos[hotel.id] ?? hotel.image, x, photoY, 58, 30)
      text(hotel.name, x + 3, photoY + 36, { size: 12, serif: true, width: 52, color: forest })
      text(hotel.category ?? '', x + 3, photoY + 36 + nameHeight, { size: 8, color: muted })
      button('Click here to check amenities >', `${business.website}/hotels/${hotel.id}`, x + 3, photoY + 41 + nameHeight, 52, 7, 7.5)
      pdf.link(x, photoY, 58, height - headingHeight, { url: `${business.website}/hotels/${hotel.id}` })
    })
    y += height + 6
  }
  if (accommodationIncluded && hotelGroups.length) {
    const meals = itineraryMealChoice(data)
    const comforts = [
      ['heating', 'Centralised heating', 'Or hot & cold AC, for warm, cosy rooms'],
      ...(meals === 'none' ? [] : [['meal', meals === 'both' ? 'Breakfast & dinner' : meals === 'breakfast' ? 'Daily breakfast' : 'Daily dinner', 'Included on every day of your stay']]),
      ['water', '24/7 hot water', 'Round the clock, in your attached bathroom'],
      ['kettle', 'Electric kettle', 'Make tea or coffee anytime in your room'],
      ['clean', 'Clean, hygienic rooms', 'Cleaned and ready before you check in'],
      ['linen', 'Fresh linen & towels', 'Crisp sheets and soft, fresh towels'],
    ]
    const comfortHeight = 98
    if (y + comfortHeight > 266) {
      page('STAY COMFORTS', 'Comfort at every stay.', 'What you can expect in your rooms.')
      y = 74
    }
    image(comfortRoomImage, 14, y, 182, 48)
    pdf.saveGraphicsState()
    pdf.setGState(new GState({ opacity: 0.82 }))
    box(14, y, 90, 48, deep)
    for (let step = 0; step < 20; step++) {
      pdf.setGState(new GState({ opacity: 0.82 * (1 - (step + 1) / 21) }))
      box(104 + step * 3, y, 3.05, 48, deep)
    }
    pdf.restoreGraphicsState()
    box(14, y, 2.5, 48, gold)
    text('COMFORTS AT YOUR STAYS', 22, y + 12, { size: 8, bold: true, color: yellow })
    text('Warm, clean and cosy.', 22, y + 24, { size: 21, serif: true, color: white })
    text('Wherever you stay with AVELOF.', 22, y + 33, { size: 9.5, color: goldPale })
    box(22, y + 38, 30, 0.7, gold)
    const columnWidth = 182 / comforts.length
    comforts.forEach(([kind, title, detail], index) => {
      const centre = 14 + columnWidth * index + columnWidth / 2
      const iconY = y + 55
      box(centre - 8, iconY, 16, 16, goldPale, 8)
      pdf.setDrawColor(gold[0], gold[1], gold[2]); pdf.setLineWidth(0.5); pdf.circle(centre, iconY + 8, 8, 'S')
      comfortIcon(kind, centre - 2.75, iconY + 5.25, forest)
      const titleHeight = text(title, centre, iconY + 22, { size: 8.5, bold: true, color: forest, width: columnWidth - 4, align: 'center' })
      text(detail, centre, iconY + 22 + titleHeight + 0.8, { size: 7, color: ink, width: columnWidth - 5, align: 'center' })
      if (index) box(14 + columnWidth * index, iconY + 2, 0.3, 36, pale)
    })
    y += comfortHeight
  }
  function comfortIcon(kind: string, x: number, y: number, color = forest) {
    if (kind === 'meal') { serviceIcon('meal', x, y, color, 5.5); return }
    pdf.saveGraphicsState()
    pdf.setDrawColor(color[0], color[1], color[2]); pdf.setLineWidth(0.45)
    if (kind === 'heating') {
      pdf.roundedRect(x + 1.9, y, 1.7, 4.2, 0.85, 0.85)
      pdf.circle(x + 2.75, y + 4.6, 1.2)
      pdf.line(x + 4.4, y + 1, x + 5.4, y + 1); pdf.line(x + 4.4, y + 2.2, x + 5.4, y + 2.2); pdf.line(x + 4.4, y + 3.4, x + 5.4, y + 3.4)
    } else if (kind === 'water') {
      pdf.line(x + 2.75, y, x + 1, y + 3); pdf.line(x + 2.75, y, x + 4.5, y + 3)
      pdf.circle(x + 2.75, y + 3.6, 1.8)
    } else if (kind === 'kettle') {
      pdf.roundedRect(x + 0.8, y + 1.6, 3.6, 3.6, 0.6, 0.6)
      pdf.line(x + 1.6, y + 1.6, x + 3.6, y + 1.6); pdf.line(x + 2.6, y + 0.6, x + 2.6, y + 1.6)
      pdf.line(x + 0.8, y + 2.4, x, y + 1.4)
      pdf.ellipse(x + 4.9, y + 3.3, 0.7, 1.1)
    } else if (kind === 'clean') {
      pdf.line(x + 2.75, y, x + 2.75, y + 5.5); pdf.line(x, y + 2.75, x + 5.5, y + 2.75)
      pdf.line(x + 1.5, y + 1.5, x + 4, y + 4); pdf.line(x + 4, y + 1.5, x + 1.5, y + 4)
    } else {
      pdf.line(x, y + 1, x, y + 5.2); pdf.line(x, y + 3.6, x + 5.5, y + 3.6); pdf.line(x + 5.5, y + 3.6, x + 5.5, y + 5.2)
      pdf.rect(x + 0.8, y + 2.2, 1.6, 1.4); pdf.line(x + 2.6, y + 2.6, x + 5.5, y + 2.6)
    }
    pdf.restoreGraphicsState()
  }
  const vehicleHeight = 73
  if (y + vehicleHeight > 266) {
    page('YOUR VEHICLE', 'Travel with your selected cab.', 'Comfortable road travel across Kashmir.')
    y = 74
  } else y += 8
  text(cabIncluded ? 'YOUR SELECTED VEHICLE' : 'OPTIONAL VEHICLE / NOT INCLUDED', 14, y, { size: 9, bold: true, color: gold })
  box(14.8, y + 5.8, 182, 56, pale, 4)
  box(14, y + 5, 182, 56, deep, 4)
  box(14, y + 5, 88, 56, white, 4)
  box(98, y + 5, 4, 56, white)
  image(vehicle.image, 18, y + 9, 80, 48)
  box(102, y + 5, 1.2, 56, gold)
  text(cabIncluded ? 'YOUR RIDE' : 'OPTIONAL RIDE', 110, y + 15, { size: 7.5, bold: true, color: yellow })
  text(vehicle.name, 110, y + 24, { size: 17, serif: true, color: white, width: 80 })
  const chips = [`${vehicle.seats} seats`, vehicle.category, cabIncluded ? 'Included' : 'Optional']
  let chipX = 110
  for (const chip of chips) {
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(8)
    const chipWidth = pdf.getTextWidth(ascii(chip)) + 7
    box(chipX, y + 32, chipWidth, 7, chip === 'Included' ? gold : goldPale, 3.5)
    text(chip, chipX + 3.5, y + 36.9, { size: 8, bold: true, color: deep })
    chipX += chipWidth + 3
  }
  if (cabIncluded) {
    check(110, y + 44.9, false, yellow)
    text('With a local, experienced driver', 115, y + 47, { size: 8.5, bold: true, color: white })
  }
  page('KNOW YOUR PACKAGE', 'Clearly included. Clearly extra.', `${data.title} / ${data.days.length} days, ${nights} nights`)
  y = 65
  const checklistHeadings = () => {
    for (const [index, label] of ['Included.', 'Not included.'].entries()) {
      const x = 14 + index * 93
      box(x, y, 89, 13, index ? red : forest)
      text(label, x + 5, y + 9, { size: 18, serif: true, color: white })
    }
    y += 13
  }
  checklistHeadings()
  const inclusionClosing = 'Would you like anything else included? Let us know; we are happy to add it to your package.'
  const gondolaNoteGap = gondolaIncluded ? 0 : 5
  const gondolaNoteHeight = gondolaIncluded ? 0 : 52
  const closingNoteHeight = Math.max(14, lines(inclusionClosing, 172, 8.5, true).length * 8.5 * 0.45864 + 7)
  const reservedChecklistHeight = gondolaNoteGap + gondolaNoteHeight + closingNoteHeight + 4
  const rowLimit = 260 - reservedChecklistHeight
  let checklistFontSize = 9
  let checklistPadding = 6
  const rowHeight = (item: string) => lines(item, 68, checklistFontSize).length * checklistFontSize * 0.45864 + checklistPadding
  const columnHeight = (items: string[]) => items.reduce((sum, item) => sum + rowHeight(item), 0)
  while (78 + Math.max(columnHeight(inclusions), columnHeight(exclusions)) > rowLimit && (checklistFontSize > 6 || checklistPadding > 2)) {
    if (checklistFontSize > 6) checklistFontSize -= 0.5
    else checklistPadding -= 0.5
  }
  if (!inclusions.length) text('No listed services included.', 19, y + 7, { size: 9, width: 75, color: muted })
  if (!exclusions.length) text('No listed exclusions.', 112, y + 7, { size: 9, width: 75, color: muted })
  const drawColumn = (items: string[], start: number, column: number, top: number) => {
    const x = 14 + column * 93
    const color = column ? red : forest
    let cy = top
    let index = start
    while (index < items.length) {
      const height = rowHeight(items[index])
      if (cy + height > rowLimit && cy > top) break
      box(x, cy, 89, height - 1, column ? blush : pale)
      check(x + 4, cy + 3, !!column, color)
      serviceIcon(items[index], x + 9, cy + 2, color, 4.5)
      text(items[index], x + 16, cy + 6, { size: checklistFontSize, width: 68, color })
      cy += height
      index++
    }
    return { next: index, bottom: cy }
  }
  let incomingNext = 0
  let outgoingNext = 0
  let top = y
  do {
    const incoming = drawColumn(inclusions, incomingNext, 0, top)
    const outgoing = drawColumn(exclusions, outgoingNext, 1, top)
    incomingNext = incoming.next
    outgoingNext = outgoing.next
    y = Math.max(incoming.bottom, outgoing.bottom)
    if (incomingNext < inclusions.length || outgoingNext < exclusions.length) {
      page('KNOW YOUR PACKAGE', 'Package checklist.', 'Your inclusions and exclusions, continued.')
      y = 65; checklistHeadings(); top = y
    }
  } while (incomingNext < inclusions.length || outgoingNext < exclusions.length)
  if (y + gondolaNoteGap + gondolaNoteHeight + closingNoteHeight + 4 > 260) {
    page('KNOW YOUR PACKAGE', 'Package details.', 'Availability and customisation notes.')
    y = 65
  }
  if (!gondolaIncluded) {
    y += gondolaNoteGap
    box(14, y, 182, gondolaNoteHeight, pale, 2)
    box(14, y, 182, 1.2, gold)
    serviceIcon('gondola', 19, y + 6, forest, 6)
    text('GULMARG GONDOLA TICKETS', 29, y + 11, { size: 11, bold: true, color: forest })
    text('Per person, subject to availability and separate from the package price.', 29, y + 16.5, { size: 7.5, color: ink, width: 160 })
    const priceTile = (x: number, label: string, price: number, note: string, highlight: boolean) => {
      box(x, y + 20, 84, 16, highlight ? forest : white, 2)
      text(label, x + 5, y + 24.5, { size: 7, bold: true, color: highlight ? goldPale : muted })
      text(money(price), x + 5, y + 30, { size: 13, bold: true, color: highlight ? white : forest })
      text(note, x + 5, y + 34.5, { size: 7, color: highlight ? goldPale : muted })
    }
    priceTile(19, 'PHASE 1', gondolaPhasePrices.phase1, 'Per person', false)
    priceTile(107, 'PHASE 1 + PHASE 2', gondolaPhasePrices.phase2, 'Per person, includes Phase 1', true)
    button('Click here to check availability on the official website and book your slot >', gondolaAvailabilityUrl, 19, y + 41, 172, 7, 8)
    y += gondolaNoteHeight + 4
  }
  box(14, y, 182, closingNoteHeight, pale, 1)
  text(inclusionClosing, 19, y + 8, { size: 8.5, bold: true, width: 172, color: forest })
  y += closingNoteHeight + 4

  const pricing = getPackagePricing(data)
  const { distribution } = pricing
  const activities = getActivityLabels(data)
  const gondolaActivity = activities.find(activity => activity.startsWith('Gulmarg Gondola tickets'))
  const gondolaItem = data.packageItems.find(item => item.id === 'gondola')
  const gondolaPhase2Selected = gondolaItem?.childOptions?.some(option => option.id === 'gondola-phase2' && option.selected) ?? false
  const gondolaTicketRate = gondolaPhase2Selected ? gondolaPhasePrices.phase2 : gondolaPhasePrices.phase1
  const gondolaTicketCount = distribution.total
  const selectedItems = data.packageItems.filter(item => item.included)
  const unionAndChainIds = new Set(['pahalgam-union', 'zojila-union', 'chain-vehicle', 'sonamarg-chain'])
  const baseDraft = { ...data, packageItems: data.packageItems.map(item => unionAndChainIds.has(item.id) ? { ...item, included: false } : item) }
  const basePricing = getPackagePricing(baseDraft)
  const baseActivities = getActivityLabels(baseDraft)
  const hasActivities = selectedItems.some(item => unionAndChainIds.has(item.id))
  const selectedUnionCab = selectedItems.some(item => ['pahalgam-union', 'zojila-union'].includes(item.id))
  const selectedChainVehicle = selectedItems.some(item => ['chain-vehicle', 'sonamarg-chain'].includes(item.id))
  const compactTransportLabels: Record<string, string> = {
    'pahalgam-union': 'Pahalgam union cabs: Aru, Betaab & Chandanwari',
    'zojila-union': 'Sonamarg union cabs: Zojila Pass',
    'chain-vehicle': 'Chain vehicles: Tangmarg → Gulmarg (snowfall)',
    'sonamarg-chain': 'Chain vehicles: Sonamarg (snowfall)',
  }
  const transportExtras = synchronizeActivityGuests(data).packageItems
    .filter(item => item.included && unionAndChainIds.has(item.id))
    .map(item => {
      const quantity = item.quantity ?? 1
      const isDefaultLabel = itineraryPackageItems.some(value => value.id === item.id && value.label === item.label)
      const label = isDefaultLabel ? compactTransportLabels[item.id] : item.label
      return quantity > 1 ? `${label} (${quantity} vehicles)` : label
    })
  const transportTotal = pricing.totalWithActivities - basePricing.totalWithActivities
  const selected = (id: string, label: string) => selectedItems.some(item => item.id === id && item.label === label)
  const combinedMeals = selected('breakfast', 'Breakfast') && selected('dinner', 'Dinner')
  const combinedTransport = selected('private-cab', 'Private vehicle throughout the trip')
    && selected('pickup-drop', 'Arrival pickup and departure drop')
    && selected('sightseeing', 'Transfers and sightseeing as per itinerary')
  const baseServices = selectedItems.flatMap(item => {
    if (item.id === 'accommodation') return [item.label]
    if (item.id === 'breakfast' || item.id === 'dinner') {
      if (combinedMeals) return item.id === 'breakfast' ? ['Breakfast & dinner'] : []
      return [item.label]
    }
    if (['private-cab', 'pickup-drop', 'sightseeing'].includes(item.id)) {
      if (combinedTransport) return item.id === 'private-cab' ? ['Private cab for sightseeing, pickup & drop'] : []
      return [item.label]
    }
    if (item.id === 'shikara') return [item.label === 'Complementary one-hour Shikara ride' ? 'One-hour Shikara ride' : item.label]
    if (item.id === 'gondola') return ['Gulmarg Gondola tickets']
    return []
  })

  const serviceIconX = 20
  const serviceX = 26
  const serviceWidth = 88
  const transportWidth = 91
  let serviceFontSize = 11
  let serviceSpacing = 3
  const tileGap = 6
  const priceBottom = 268
  const arrowGap = 8
  const oneLineWidth = (service: string, size: number) => {
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(size)
    const parts = service.split(' → ')
    return parts.reduce((width, part) => width + pdf.getTextWidth(ascii(part)), 0) + (parts.length - 1) * arrowGap
  }
  const transportSize = (service: string) => {
    let size = serviceFontSize
    while (size > 8 && oneLineWidth(service, size) > transportWidth) size -= 0.5
    return size
  }
  const serviceHeight = (service: string, withActivities = false) => withActivities
    ? Math.max(5.5, transportSize(service) * 0.45864 + serviceSpacing)
    : Math.max(5.5, lines(service, serviceWidth, serviceFontSize, true).length * serviceFontSize * 0.45864 + serviceSpacing)
  const tileServices = (withActivities: boolean) => withActivities ? transportExtras : [...baseServices, ...baseActivities.filter(activity => !activity.startsWith('Gulmarg Gondola tickets'))]
  const withExtrasHeading = [selectedUnionCab ? 'UNION CABS' : '', selectedChainVehicle ? 'CHAIN VEHICLES' : ''].filter(Boolean).join(' & ') || 'SELECTED ACTIVITIES'
  const refundNoteHeight = 22
  const tileServiceHeight = (withActivities: boolean) => tileServices(withActivities).reduce((height, service) => height + serviceHeight(service, withActivities), 0)
  const serviceListOffset = 17
  const perPersonRows = (adult: number, child: number) => [
    ...(distribution.numAdults ? [{ value: adult, label: distribution.numChildren ? 'per adult' : 'per person' }] : []),
    ...(distribution.numChildren ? [{ value: child, label: 'per child' }] : []),
  ]
  const perPersonBoxHeight = 29
  const transportBoxHeight = 35
  // Price box is centred on the service list, which starts below the tile heading.
  const tileLayout = (withActivities: boolean) => {
    const boxHeight = withActivities ? transportBoxHeight : perPersonBoxHeight
    const listTop = serviceListOffset - 3.5
    const listBottom = serviceListOffset + tileServiceHeight(withActivities) - serviceSpacing + 1
    const listCenter = (listTop + listBottom) / 2
    const boxOffset = Math.max(10, listCenter - boxHeight / 2)
    const listShift = Math.max(0, boxOffset + boxHeight / 2 - listCenter)
    return { boxOffset, listShift, height: Math.max(boxOffset + boxHeight + 5, listBottom + listShift + 5) }
  }
  const tileBaseHeight = (withActivities: boolean) => tileLayout(withActivities).height
  const summaryRowsEnd = 19 + (perPersonRows(0, 0).length - 1) * 9
  const summaryHeight = summaryRowsEnd + 20
  const gondolaRowHeight = gondolaActivity ? 38 : 0
  const priceAreaHeight = () => 9 + tileBaseHeight(false) + tileGap + (hasActivities ? tileBaseHeight(true) + tileGap + summaryHeight + tileGap + refundNoteHeight + tileGap : 0) + gondolaRowHeight
  while (serviceFontSize > 9.5 && priceAreaHeight() > priceBottom - 70 + tileGap) serviceFontSize -= 0.5
  while (serviceSpacing > 2 && priceAreaHeight() > priceBottom - 70 + tileGap) serviceSpacing -= 0.5
  page('YOUR PACKAGE PRICE', 'Your payment breakdown.', 'The package price excludes union cabs and chain vehicles; their prices are shown separately below.')
  pricePages.add(pdf.getNumberOfPages())
  y = 70
  text('YOUR PACKAGE PRICE', 14, y + 4, { size: 8, bold: true, color: forest })
  y += 9
  const ensureSpace = (height: number) => {
    if (y + height > priceBottom) {
      page('YOUR PACKAGE PRICE', 'Your payment breakdown.', 'Package prices with and without union cabs and chain vehicles.')
      pricePages.add(pdf.getNumberOfPages())
      y = 70
    }
  }
  const darkPanel = (x: number, width: number, height: number) => {
    box(x, y, width, height, deep, 2)
    const pageNumber = pdf.getNumberOfPages()
    lightWatermarkRegions.set(pageNumber, [...(lightWatermarkRegions.get(pageNumber) ?? []), { x, y, width, height }])
    box(x, y, width, 1.5, gold)
  }
  const fittedMoney = (value: number, x: number, position: number, size: number, width: number, color: number[], suffix = '') => {
    const label = `${money(Math.round(value))}${suffix}`
    while (size > 6 && lines(label, width, size, true).length > 1) size -= 0.5
    text(label, x, position, { size, bold: true, color })
  }
  function priceTile(withActivities: boolean) {
    const { height, boxOffset, listShift } = tileLayout(withActivities)
    ensureSpace(height)
    darkPanel(14, 182, height)
    text(withActivities ? `${withExtrasHeading} PRICE` : 'WITHOUT UNION CABS & CHAIN VEHICLES', 20, y + 7.5, { size: 9, bold: true, color: yellow, width: 100 })
    let serviceY = y + serviceListOffset + listShift
    for (const service of tileServices(withActivities)) {
      const size = withActivities ? transportSize(service) : serviceFontSize
      const iconCenter = /shikara|boat/i.test(service) ? 3.4 / 5 * 4.5 : 4.5 / 2
      serviceIcon(service, serviceIconX, serviceY - size * 0.3528 * 0.72 / 2 - iconCenter, yellow, 4.5)
      if (withActivities) {
        let x = serviceX
        service.split(' → ').forEach((part, index, parts) => {
          text(part, x, serviceY, { size, bold: true, color: white })
          pdf.setFont('helvetica', 'bold'); pdf.setFontSize(size)
          x += pdf.getTextWidth(ascii(part))
          if (index < parts.length - 1) {
            const arrowY = serviceY - size * 0.3528 * 0.36
            pdf.setDrawColor(yellow[0], yellow[1], yellow[2]); pdf.setLineWidth(0.45)
            pdf.line(x + 1.8, arrowY, x + arrowGap - 1.8, arrowY)
            pdf.line(x + arrowGap - 3, arrowY - 1, x + arrowGap - 1.8, arrowY)
            pdf.line(x + arrowGap - 3, arrowY + 1, x + arrowGap - 1.8, arrowY)
            x += arrowGap
          }
        })
      } else {
        text(service, serviceX, serviceY, { size, bold: true, color: white, width: serviceWidth })
      }
      serviceY += serviceHeight(service, withActivities)
    }
    const boxY = y + boxOffset
    if (withActivities) {
      box(120, boxY, 70, transportBoxHeight, yellow, 2)
      text('TOTAL PRICE', 126, boxY + 7.5, { size: 9, bold: true, color: deep, width: 58 })
      fittedMoney(transportTotal, 126, boxY + 17.5, 19, 58, deep)
      text('Price may vary depending on the vehicle chosen.', 126, boxY + 24, { size: 8, color: deep, width: 58 })
    } else {
      box(120, boxY, 70, perPersonBoxHeight, yellow, 2)
      text('PRICE PER PERSON', 126, boxY + 7.5, { size: 9, bold: true, color: deep, width: 58 })
      const rows = perPersonRows(basePricing.adultWithActivities, basePricing.childWithActivities)
      const columnWidth = 58 / rows.length
      rows.forEach((row, index) => {
        const x = 126 + index * columnWidth
        fittedMoney(row.value, x, boxY + 18, rows.length > 1 ? 15 : 19, columnWidth - 2, deep)
        text(row.label, x, boxY + 24, { size: 8.5, color: deep })
      })
    }
    y += height + tileGap
  }
  function summaryTiles() {
    ensureSpace(summaryHeight)
    const tiles = [
      { x: 14, heading: 'WITHOUT UNION CABS & CHAIN VEHICLES', band: goldPale, bandText: forest, adult: basePricing.adultWithActivities, child: basePricing.childWithActivities, total: basePricing.totalWithActivities },
      { x: 107, heading: `WITH ${withExtrasHeading}`, band: yellow, bandText: deep, adult: pricing.adultWithActivities, child: pricing.childWithActivities, total: pricing.totalWithActivities },
    ]
    for (const tile of tiles) {
      darkPanel(tile.x, 89, summaryHeight)
      box(tile.x, y, 89, 9.5, tile.band, 2)
      box(tile.x, y + 6.5, 89, 3, tile.band)
      text(tile.heading, tile.x + 44.5, y + 6.4, { size: 9, bold: true, color: tile.bandText, align: 'center' })
      const rows = perPersonRows(tile.adult, tile.child)
      rows.forEach((row, index) => fittedMoney(row.value, tile.x + 5, y + 19 + index * 9, rows.length > 1 ? 13 : 15, 79, white, ` ${row.label}`))
      text('TOTAL PACKAGE PRICE', tile.x + 5, y + summaryRowsEnd + 7, { size: 8, bold: true, color: goldPale, width: 79 })
      fittedMoney(tile.total, tile.x + 5, y + summaryRowsEnd + 15, 18, 79, yellow)
    }
    y += summaryHeight + tileGap
  }
  priceTile(false)
  if (hasActivities) {
    priceTile(true)
    ensureSpace(refundNoteHeight)
    box(14, y, 182, refundNoteHeight, yellow, 2)
    // Pictogram for guests who may not read English: cab crossed out (not used), arrow, pay ₹0.
    const midY = y + refundNoteHeight / 2
    const noteLines = ['Unused union cabs or chain vehicles?', 'You don\'t pay.']
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(12)
    const noteWidth = Math.max(...noteLines.map(line => pdf.getTextWidth(line)))
    const pictogramWidth = 18 + 4 + 10 + 4 + 24
    let px = 14 + (182 - (pictogramWidth + 7 + noteWidth)) / 2
    const cx = px + 9
    box(cx - 8.5, midY - 8.5, 17, 17, white, 8.5)
    serviceIcon('vehicle', cx - 4.75, midY - 4.75, deep, 9.5)
    pdf.setDrawColor(red[0], red[1], red[2]); pdf.setLineWidth(1.2)
    pdf.circle(cx, midY, 8.5, 'S')
    pdf.line(cx - 6, midY - 6, cx + 6, midY + 6)
    px += 22
    pdf.setDrawColor(deep[0], deep[1], deep[2]); pdf.setLineWidth(1.1)
    pdf.line(px, midY, px + 9.5, midY); pdf.line(px + 6.5, midY - 2.8, px + 10, midY); pdf.line(px + 6.5, midY + 2.8, px + 10, midY)
    px += 14
    box(px, midY - 7.5, 24, 15, [31, 157, 85], 3)
    text('₹ 0', px + 12, midY + 2.6, { size: 15, bold: true, color: white, align: 'center' })
    px += 31
    text(noteLines[0], px, midY - 1.2, { size: 12, bold: true, color: deep })
    text(noteLines[1], px, midY + 5, { size: 12, bold: true, color: deep })
    y += refundNoteHeight + tileGap
    summaryTiles()
  }
  if (gondolaActivity) {
    if (y + gondolaRowHeight > priceBottom) {
      page('YOUR PACKAGE PRICE', 'Your payment breakdown.', 'Gulmarg Gondola ticket details.')
      pricePages.add(pdf.getNumberOfPages())
      y = 70
    }
    box(14, y, 182, gondolaRowHeight, deep, 2)
    box(14, y, 182, 1.5, gold)
    const pageNumber = pdf.getNumberOfPages()
    lightWatermarkRegions.set(pageNumber, [...(lightWatermarkRegions.get(pageNumber) ?? []), { x: 14, y, width: 182, height: gondolaRowHeight }])
    serviceIcon(gondolaActivity, 19, y + 5, yellow, 5)
    text(gondolaActivity, 26, y + 8, { size: 8.5, bold: true, color: white, width: 164 })
    text(`Phase 1: ${money(gondolaPhasePrices.phase1)} per person / Phase 1 + Phase 2: ${money(gondolaPhasePrices.phase2)} per person`, 26, y + 18, { size: 7.5, bold: true, color: yellow, width: 164 })
    text(`Selected ticket total: ${gondolaTicketCount} x ${money(gondolaTicketRate)} = ${money(gondolaTicketCount * gondolaTicketRate)}. Separate from package price.`, 26, y + 28, { size: 7, bold: true, color: white, width: 164 })
    y += gondolaRowHeight
  }
  y += 3
  {
    page('A FEW SIMPLE ESSENTIALS', 'Before you travel.', 'Travel guidance and terms for your journey.')
    y = 70
    const pairs = Array.from({ length: Math.ceil(data.tips.length / 2) }, (_, index) => data.tips.slice(index * 2, index * 2 + 2))
    const termsHeight = 14 + itineraryTerms.reduce((sum, term) =>
      sum + 8 + lines(term.detail, 168, 9).length * 9 * 0.45864 + 3, 0)
    const heights = () => pairs.map(pair => Math.max(...pair.map(tip =>
      18 + lines(tip.title, 71, 12, true).length * 5.51 + lines(tip.detail, 79, detailSize).length * detailSize * 0.45864)))
    let detailSize = 10
    const tipsSpace = () => heights().reduce((sum, height) => sum + height, 0) + Math.max(0, pairs.length - 1) * 5
    const availableHeight = 263 - y
    while (tipsSpace() + (pairs.length ? 7 : 0) + termsHeight > availableHeight && detailSize > 9) detailSize -= 0.5
    const together = tipsSpace() + (pairs.length ? 7 : 0) + termsHeight <= availableHeight
    if (!together) {
      while (tipsSpace() > availableHeight && detailSize > 7) detailSize -= 0.5
      if (tipsSpace() > availableHeight) throw new Error('Shorten the travel tips so they fit on one page.')
    }
    const minimumHeights = heights()
    pairs.forEach((pair, row) => {
      const height = minimumHeights[row]
      pair.forEach((tip, index) => {
        const x = 14 + index * 93
        box(x, y, 89, height, pale, 1); box(x, y, 1.4, height, gold)
        serviceIcon(tip.title, x + 4, y + 5, forest, 5)
        const headingHeight = text(tip.title, x + 12, y + 10, { size: 12, bold: true, width: 71, color: forest })
        text(tip.detail, x + 5, y + 13 + headingHeight, { size: detailSize, width: 79 })
      })
      y += height + 5
    })
    if (!together) {
      page('BEFORE YOU TRAVEL', 'Terms and conditions.', 'Please review these terms for your journey.')
      y = 70
    } else {
      if (pairs.length) y += 2
      serviceIcon('Terms and conditions', 14, y + 4, forest, 6)
      text('Terms and conditions.', 22, y + 7, { size: 18, serif: true, color: forest })
      y += 14
    }
    for (const term of itineraryTerms) {
      serviceIcon(term.title, 14, y + 1, forest, 5)
      text(term.title, 21, y + 4, { size: 9.5, bold: true, color: forest })
      y += 8
      y += text(term.detail, 21, y, { size: 9, width: 166, color: deep }) + 3
    }
  }
  page('PAYMENT DETAILS', 'A personal touch.', 'Choose UPI or a bank transfer and verify the recipient before paying.', true)
  paymentIcon('payment', 14, 36)
  const paymentPageNumber = pdf.getNumberOfPages()
  box(14, 69, 182, 99, pale, 3)
  box(14, 69, 182, 2, forest)
  const upiUrl = itineraryUpiUrl(itineraryPayment)
  image(upiLogo, 22, 73, 24.3, 12)
  paymentIcon('scan', 51, 82)
  text('CLICK TO PAY', 58, 82, { size: 8, bold: true, color: muted })
  pdf.link(51, 75, 35, 10, { url: upiUrl })
  drawQr(upiUrl, 22, 88, 59)
  pdf.link(22, 88, 59, 59, { url: upiUrl })
  paymentAppLogos.forEach((logo, index) => image(logo, 29 + index * 16, 150, 13, 13))
  paymentIcon('person', 92, 83)
  text('ACCOUNT HOLDER', 99, 83, { size: 8, bold: true, color: muted })
  text(itineraryPayment.accountName, 92, 94, { size: 15, bold: true, color: forest, width: 94 })
  paymentIcon('id', 92, 109)
  text('UPI ID', 99, 109, { size: 8, bold: true, color: muted })
  text(itineraryPayment.upiId, 92, 119, { size: 12, bold: true, color: forest, width: 94 })
  text(`AVELOF is personally managed by its owner, ${itineraryPayment.accountName}.`, 92, 137, { size: 9, color: ink, width: 94 })
  box(14, 177, 182, 62, white, 3)
  box(14, 177, 2, 62, gold)
  paymentIcon('bank', 22, 184)
  text('BANK TRANSFER', 29, 184, { size: 8, bold: true, color: gold })
  text(itineraryPayment.bankName, 22, 191, { size: 10, bold: true, color: forest })
  if (/^hdfc(?: bank)?$/i.test(itineraryPayment.bankName)) image(hdfcLogo, 165, 179, 22.1, 14)
  rule(22, 196, 166, pale)
  paymentIcon('person', 22, 207)
  text('Account holder', 29, 207, { size: 9, color: muted })
  text(itineraryPayment.accountName, 82, 207, { size: 11, bold: true, color: forest })
  paymentIcon('id', 22, 219)
  text('Account number', 29, 219, { size: 9, color: muted })
  text(itineraryPayment.accountNumber, 82, 219, { size: 11, bold: true, color: forest })
  paymentIcon('bank', 22, 231)
  text('IFSC code', 29, 231, { size: 9, color: muted })
  text(itineraryPayment.ifsc, 82, 231, { size: 11, bold: true, color: forest })
  text('Please verify the recipient details before paying. Payment does not confirm a booking.', 14, 253, { size: 9, color: muted, width: 182 })

  pdf.addPage(); box(0, 0, 210, 297, deep)
  image(gallery.houseboat.image, 0, 0, 210, 108)
  box(14, 14, 65, 29, deep)
  text(business.name, 19, 28, { size: 25, bold: true, color: white })
  text('BEYOND EXPECTATIONS', 20, 36, { size: 7, color: yellow })
  text('Your next chapter?', 13, 137, { size: 36, serif: true, color: white })
  text('Make it Kashmir.', 13, 154, { size: 36, serif: true, color: yellow })
  text('Thank you for choosing to explore with AVELOF.', 14, 166, { size: 12, color: white })
  function contactIcon(kind: 'phone' | 'email' | 'website' | 'instagram', x: number, y: number, color = yellow) {
    pdf.setDrawColor(color[0], color[1], color[2]); pdf.setLineWidth(0.45)
    if (kind === 'email') {
      pdf.roundedRect(x, y, 5.5, 4, 0.4, 0.4)
      pdf.line(x, y, x + 2.75, y + 2.4); pdf.line(x + 2.75, y + 2.4, x + 5.5, y)
    } else if (kind === 'website') {
      pdf.circle(x + 2.5, y + 2, 2.5); pdf.ellipse(x + 2.5, y + 2, 1.1, 2.5)
      pdf.line(x, y + 2, x + 5, y + 2)
    } else if (kind === 'instagram') {
      pdf.roundedRect(x, y - 0.5, 5, 5, 1.2, 1.2); pdf.circle(x + 2.5, y + 2, 1.15)
      pdf.circle(x + 3.8, y + 0.7, 0.2)
    } else {
      pdf.lines([[1, 1.4], [-0.8, 0.9], [1.8, 1.8], [0.9, -0.8], [1.4, 1], [-0.6, 1.1], [-1.6, 0], [-3, -3], [0, -1.6], [0.9, -0.6]], x, y, [1, 1], 'S', true)
    }
  }
  box(14, 177, 182, 46, forest, 2)
  image(avelofLogo, 20, 181, 8, 8)
  text(business.name, 31, 187.5, { size: 13, bold: true, color: yellow })
  text('Truth Trust Transparency Born in Kashmir, rooted in Kashmir', 20, 196, { size: 7.5, color: white })
  const contacts = [
    { kind: 'phone', label: itineraryContact.phone, url: `tel:${business.phone.replace(/[^\d+]/g, '')}` },
    { kind: 'email', label: business.email, url: `mailto:${business.email}` },
    { kind: 'website', label: 'avelof.in', url: business.website },
    { kind: 'instagram', label: business.instagramHandle, url: business.instagram },
  ] as const
  contacts.forEach((contact, index) => {
    const x = 20 + index % 2 * 91, y = 207 + Math.floor(index / 2) * 10
    iconLink(contact.kind, contact.label, contact.url, x, y, 10.5, white)
  })
  box(14, 225, 182, 38, forest, 2)
  text('STAY CONNECTED', 20, 233, { size: 7.5, bold: true, color: yellow })
  text('Follow our journey.', 20, 244, { size: 19, serif: true, color: white })
  link(`Instagram: ${business.instagramHandle}`, business.instagram, 20, 254, 85, white, 10)
  text('CLICK FOR INSTAGRAM', 133.5, 223, { size: 6, bold: true, color: yellow, align: 'center' })
  text('CLICK FOR WEBSITE', 174.5, 223, { size: 6, bold: true, color: yellow, align: 'center' })
  drawQr(business.instagram, 118, 229, 31)
  pdf.link(114, 219, 39, 41, { url: business.instagram })
  drawQr(business.website, 159, 229, 31)
  pdf.link(155, 219, 39, 41, { url: business.website })
  link('Let us customize your Kashmir journey >', `${business.website}/#custom-trip`, 14, 269, 182, white, 10)
  const pageCount = pdf.getNumberOfPages()
  for (let n = 1; n <= pageCount; n++) {
    pdf.setPage(n)
    const watermark = (color: number[], opacity: number) => {
      pdf.saveGraphicsState()
      pdf.setGState(pdf.GState({ opacity }))
      pdf.setTextColor(color[0], color[1], color[2])
      pdf.setFont('helvetica', 'bold')
      pdf.setFontSize(44)
      pdf.text('www.avelof.in', 129, 201, { align: 'center', angle: 60 })
      pdf.restoreGraphicsState()
    }
    if (!pricePages.has(n)) watermark(forest, 0.16)
    if (n > 1 && n < pageCount && !pricePages.has(n)) {
      for (const region of lightWatermarkRegions.get(n) ?? []) {
        pdf.saveGraphicsState()
        pdf.rect(region.x, region.y, region.width, region.height, null); pdf.clip(); pdf.discardPath()
        watermark(white, 0.3)
        pdf.restoreGraphicsState()
      }
    }
    if (n === paymentPageNumber) drawQr(upiUrl, 22, 88, 59)
    const color = n === pageCount ? white : muted
    rule(14, 274, 182, n === pageCount ? gold : pale)
    if (n !== pageCount) text(itineraryContact.name, 22, 280, { size: 7, bold: true, color })
    contacts.forEach((contact, index) => {
      const x = [14, 64, 117, 157][index]
      iconLink(contact.kind, contact.label, contact.url, x, 286, 8, color)
    })
    text(`${n} / ${pageCount}`, 196, 294, { size: 7, color, align: 'right' })
  }
  return pdf
}
