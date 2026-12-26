import { business, itineraryContact } from '../config.ts'
import { kashmirPhotoGallery as gallery } from '../data/kashmirPhotoGallery.ts'
import { itineraryTerms } from '../data/itineraryTerms.ts'
import { itineraryPackageDetails, itineraryStays, selectedStayHotels, stayDisplayName, getPackagePricing, getActivityLabels, gondolaPhasePrices } from '../data/itineraryBuilder.ts'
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
  goldPale: [248, 244, 232], bluePale: [235, 242, 246],
  red: [157, 69, 53], blush: [250, 239, 234], white: [255, 255, 255], yellow: [222, 188, 123],
}
const ascii = (value: string) => value.normalize('NFKD').replace(/[·–—]/g, '-').replace(/[’‘]/g, "'").replace(/[^\x20-\x7e₹\n]/g, '')
const money = (value: number) => `₹ ${value.toLocaleString('en-IN')}`
const avelofLogo = '/app-icon-512.png'
const hdfcLogo = '/images/hdfc-bank.png'
const upiLogo = '/images/upi.png'
const desktopHomepageImage = '/images/itinerary-homepage-desktop.png'
const paymentAppLogos = ['/images/phonepe.png', '/images/google-pay.png', '/images/paytm.png']
const imageCache = new Map<string, Uint8Array>()
const fontCache = new Map<string, string>()
const gondolaAvailabilityUrl = 'https://etickets.jammukashmircablecar.com/Ticket/Login.aspx'
const optionalTransportNote = 'Unused union-cab and snow-chain charges will be refunded or not collected. Union cabs are optional; chains depend on snowfall and road conditions.'

/** Builds the actual document used by both admin preview and download. */
export async function buildEditableItineraryPdf(input: ItineraryDraft, hotels: Hotel[], signal?: AbortSignal, payment?: ItineraryPayment) {
  const data = itineraryDraftSchema.parse(synchronizeActivityGuests(input))
  const itineraryPayment = payment ? itineraryPaymentSchema.parse(payment) : await loadItineraryPayment(signal)
  const { inclusions, exclusions, mealPlan } = itineraryPackageDetails(data)
  const accommodationIncluded = data.packageItems.some(item => item.id === 'accommodation' && item.included)
  const cabIncluded = data.packageItems.some(item => item.id === 'private-cab' && item.included)
  const { jsPDF } = await import('jspdf')
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', compress: true })
  const lightWatermarkRegions = new Map<number, { x: number; y: number; width: number; height: number }[]>()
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
  const { forest, deep, gold, ink, muted, paper, pale, goldPale, bluePale, red, blush, white, yellow } = colors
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
  const paths = new Set([avelofLogo, hdfcLogo, upiLogo, desktopHomepageImage, ...paymentAppLogos, gallery.valleyRiver.image, gallery.houseboat.image, vehicle.image, ...data.days.map(day => day.image),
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
  function link(label: string, url: string, x: number, y: number, width: number, color = forest, size = 9) {
    text(label, x, y, { size, color, bold: true })
    rule(x, y + 1.5, Math.min(width, pdf.getTextWidth(ascii(label))), color)
    pdf.link(x, y - 5, width, 10, { url })
  }
  function button(label: string, url: string, x: number, y: number, width: number, height: number, size: number) {
    box(x, y, width, height, forest, 1.5)
    text(label, x + width / 2, y + height / 2 + size * 0.127, { size, color: white, bold: true, align: 'center' })
    pdf.link(x, y, width, height, { url })
  }
  function page(kicker: string, title: string, subtitle: string, showLogo = false) {
    pdf.addPage(); box(0, 0, 210, 297, paper)
    if (showLogo) image(avelofLogo, 14, 7, 13, 13)
    text(business.name, showLogo ? 30 : 14, 18, { size: 17, bold: true, color: forest })
    text('BEYOND EXPECTATIONS', 196, 17, { size: 7.5, color: muted, align: 'right' })
    rule(14, 24, 182, pale)
    text(kicker, showLogo ? 21 : 14, 36, { size: 8, bold: true, color: gold })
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
      pdf.roundedRect(px(0.4), py(1.1), 4.2 * scale, 2.7 * scale, 0.4 * scale, 0.4 * scale)
      pdf.line(px(1), py(1.2), px(1.6), py(0.3))
      pdf.line(px(1.6), py(0.3), px(3.5), py(0.3))
      pdf.line(px(3.5), py(0.3), px(4), py(1.2))
      pdf.circle(px(1.5), py(4), 0.45 * scale)
      pdf.circle(px(3.5), py(4), 0.45 * scale)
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
  text(business.name, 14, 12, { size: 22, bold: true, color: white })
  text('BEYOND EXPECTATIONS', 15, 17, { size: 6.5, color: yellow })
  text('PREPARED ESPECIALLY FOR', 15, 23, { size: 6.5, color: yellow })
  let guestSize = 19
  while (lines(data.guestName, 105, guestSize, true).length > 1 && guestSize > 5) guestSize -= 0.5
  text(data.guestName, 15, 31, { size: guestSize, bold: true, color: white, width: 105 })
  text(`${data.days.length} DAYS / ${nights} ${nights === 1 ? 'NIGHT' : 'NIGHTS'}`, 196, 12, { size: 10, color: white, align: 'right' })
  const tripMonth = data.travelDate ? new Date(`${data.travelDate}T00:00:00Z`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' }).toUpperCase() : ''
  text(`${data.travellers} GUESTS${tripMonth ? ` / ${tripMonth}` : ''}`, 196, 19, { size: 8, color: yellow, align: 'right' })
  box(126, 24.5, 82, 8, white, 3.5)
  pdf.setDrawColor(gold[0], gold[1], gold[2]); pdf.setLineWidth(0.35); pdf.roundedRect(126, 24.5, 82, 8, 3.5, 3.5, 'S')
  pdf.setDrawColor(muted[0], muted[1], muted[2]); pdf.setLineWidth(0.35)
  pdf.circle(131, 27.5, 1)
  pdf.line(131.7, 28.2, 132.8, 29.3)
  text('www.avelof.in', 135, 29.5, { size: 8.2, bold: true, color: deep })
  image(gallery.houseboat.image, 0, 35, 105, 64)
  box(105, 35, 105, 64, paper, 1.2)
  pdf.setDrawColor(gold[0], gold[1], gold[2]); pdf.setLineWidth(0.45); pdf.roundedRect(105, 35, 105, 64, 1.2, 1.2, 'S')
  image(desktopHomepageImage, 106, 36, 103, 62)
  box(0, 99, 210, 198, deep)
  box(14, 41, 28, 8, deep, 1)
  text(data.tier.toUpperCase(), 18, 46.5, { size: 8, bold: true, color: yellow })
  iconBeside('package', 14, 106, 9, gold, 5)
  text('YOUR KASHMIR EXPERIENCE', 21, 106, { size: 9, bold: true, color: gold })
  let coverTitleSize = 22
  while (coverTitleSize > 8 && lines(data.title, 92, coverTitleSize, false, true).length * coverTitleSize * 0.45864 > 22) coverTitleSize -= 0.5
  if (lines(data.title, 92, coverTitleSize, false, true).length * coverTitleSize * 0.45864 > 22) throw new Error('Shorten the package title so it fits the cover.')
  text(data.title, 14, 116, { size: coverTitleSize, serif: true, color: white, width: 94 })
  text('YOUR JOURNEY AT A GLANCE', 117, 106, { size: 7.5, bold: true, color: gold })
  text(`${data.days.length} days / ${nights} ${nights === 1 ? 'night' : 'nights'}`, 117, 114, { size: 16, serif: true, color: white })
  text(`${data.travellers} ${data.travellers === 1 ? 'guest' : 'guests'}${accommodationIncluded && data.roomsPerNight !== null ? ` / ${data.roomsPerNight} ${data.roomsPerNight === 1 ? 'room' : 'rooms'} per night` : ''}`, 117, 121, { size: 10, bold: true, color: pale, width: 79 })
  box(117, 124, 34, 11, forest, 1)
  text(`${data.advancePercent}% ADVANCE`, 119, 131.5, { size: 8.5, bold: true, color: white })
  box(154, 124, 42, 11, yellow, 1)
  text(`${100 - data.advancePercent}% AFTER THE TRIP`, 156, 131.5, { size: 8, bold: true, color: deep, width: 38 })
  text('Package price and inclusions are on the Know Your Package page.', 14, 135, { size: 8, width: 182, color: pale })
  box(14, 150, 182, 23, forest, 1)
  box(14, 150, 1.5, 23, gold)
  text('Your itinerary. Fully customizable.', 20, 157, { size: 13, serif: true, color: white })
  text('Tell us how you would like to travel.', 20, 162, { size: 8, color: pale })
  link('CLICK HERE TO CUSTOMIZE YOUR TRIP >', `${business.website}/#custom-trip`, 20, 169, 91, yellow, 8)
  contactIcon('phone', 143, 164, yellow)
  link(itineraryContact.phone, `tel:${business.phone.replace(/[^\d+]/g, '')}`, 152, 169, 38, yellow, 9)
  text(itineraryContact.name, 143, 158, { size: 8, bold: true, color: yellow })
  text('Exact hotel names are confirmed before booking.', 14, 177, { size: 9, bold: true, color: yellow, width: 182 })
  text('See the next pages for the hotel options, inclusions, pricing and travel notes.', 14, 185, { size: 8, color: pale, width: 182 })
  const category = tourPackages.find(trip => trip.id === data.tier)!.hotelStandard
  const summaryCards: [string, string, string, number[]][] = [
    [Object.keys(data.hotelTiers ?? {}).length ? 'DEFAULT HOTEL CATEGORY' : 'HOTEL CATEGORY', accommodationIncluded ? category : 'Accommodation not included', 'hotel', pale],
    ['MEAL PLAN', mealPlan, 'meal', goldPale],
    ['SELECTED VEHICLE', `${data.transport}${cabIncluded ? '' : ' (not included)'}`, 'vehicle', bluePale],
  ]
  summaryCards.forEach(([label, value, icon, background], i) => {
    const x = 14 + i * 62
    box(x, 212, 55, 22, background, 1.2)
    serviceIcon(icon, x + 4, 220.75, [201, 137, 16], 4.5)
    text(label, x + 10.5, 219.5, { size: 6.7, bold: true, color: muted, width: 41 })
    text(value, x + 10.5, 227, { size: 8.2, bold: true, color: forest, width: 41 })
  })
  box(14, 241, 182, 26, forest, 1.2)
  const routeStops = [data.arrivalLocation, ...data.days.map(day => day.destination)].filter((place, i, places) => i === 0 || place !== places[i - 1])
  const route = `START: ${(routeStops.length === 1 ? [...routeStops, routeStops[0]] : routeStops).join('  ->  ')} : END`
  const routeRows = lines(route, 171, 8.5, true)
  text('YOUR ROUTE', 20, 246, { size: 6.5, bold: true, color: yellow })
  rule(20, 248, 170, gold)
  text(routeRows.length <= 2 ? route : `START: ${data.arrivalLocation} -> ${data.days.length} days of discovery -> ${data.days.at(-1)!.destination} : END`, 20, 253, { size: 8.5, bold: true, width: 171, color: white })
  text(`${nights} overnight ${nights === 1 ? 'stay' : 'stays'} / ${stays.length} overnight destinations`, 20, 264, { size: 8.5, color: pale })

  page('AVELOF PROMISES', 'Why choose AVELOF?', 'Travel with clarity.')
  const promises: [string, string, string, boolean][] = [
    ['Born and rooted in Kashmir', 'Local knowledge, built by people who call the valley home.', 'package', true],
    ['No hidden charges', 'Clear inclusions and exclusions, explained before you decide.', 'payment', false],
    ['24/7 support', 'A reachable local team before and during your journey.', 'support', false],
    ['Your safety first', 'Routes, weather and activities are checked with care.', 'safety', false],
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
    box(x, y, width, 38, white, 2)
    box(x, y, width, 1.2, gold)
    box(x + 6, y + 11, 16, 16, forest, 8)
    serviceIcon(icon, x + 14 - 4.5, y + 19 - 4.5, gold, 9)
    text(heading, x + 30, y + 14, { size: 11, bold: true, color: forest, width: width - 38 })
    text(detail, x + 30, y + 20.5, { size: 8.5, color: ink, width: width - 38 })
    if (full) row++
    else if (++col === 2) { col = 0; row++ }
  })
  text('Your itinerary, your choices. We confirm availability and final details with you before booking.', 14, 256, { size: 9, width: 182, color: forest })

  let y = 0
  let cardOnPage = 0
  for (const [index, day] of data.days.entries()) {
    const titleHeight = lines(day.title, 95, 13, false, true).length * 13 * 0.3528 * 1.3
    const start = index === 0 ? data.arrivalLocation : data.days[index - 1].overnight
    const routeDetails = itineraryRouteLegs(start, day.destination, day.overnight, day.dayType)
    const routeHeight = routeDetails.length * (7.5 * 0.3528 * 1.3 + 0.7)
    const detailHeight = lines(day.detail, 95, 9).length * 9 * 0.3528 * 1.3
    const bulletHeights = day.bullets.map(point => lines(`- ${point}`, 95, 8.5).length * 8.5 * 0.3528 * 1.3)
    const roomLabel = day.overnight && accommodationIncluded && data.roomsPerNight !== null ? `ROOMS / ${roomSummary}` : ''
    const overnightLabel = day.overnight ? `OVERNIGHT / ${day.overnight} / ${stayDisplayName(data, day.overnight, day.overnightType)}` : 'DEPARTURE / NO OVERNIGHT STAY'
    const overnightRows = lines(overnightLabel, 95, 8.3, true).length
    const roomRows = roomLabel ? lines(roomLabel, 88, 8, true).length : 0
    const overnightLineHeight = 8.3 * 0.3528 * 1.3
    const cardHeight = Math.max(55, 11 + titleHeight + 1 + routeHeight + detailHeight + 1 + bulletHeights.reduce((a, b) => a + b, 0) + (overnightRows + roomRows) * overnightLineHeight + 2)
    if (cardHeight > 196) throw new Error(`Day ${index + 1} has too much text for one page. Shorten its description or highlights.`)
    if (!cardOnPage || cardOnPage === 3 || y + cardHeight > 261) {
      page('YOUR DAY-BY-DAY JOURNEY', 'Arrive. Explore. Unwind.', 'A journey built around your chosen places.')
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
    for (const leg of routeDetails) {
      const distance = leg.estimate ? `${leg.from} to ${leg.to}: ${leg.estimate.distance}` : `${leg.from} to ${leg.to}: distance to be confirmed`
      const time = leg.estimate ? `${leg.estimate.time} driving` : 'driving time to be confirmed'
      iconBeside('distance', textX, cursor, 7.5, gold, 4)
      text(distance, textX + 7, cursor, { size: 7.5, bold: true, color: forest })
      const timeX = textX + 7 + pdf.getTextWidth(ascii(distance)) + 4
      iconBeside('time', timeX, cursor, 7.2, gold, 4)
      text(time, timeX + 7, cursor, { size: 7.2, color: muted })
      cursor += 7.5 * 0.3528 * 1.3 + 0.7
    }
    cursor += text(day.detail, textX, cursor, { size: 9, width: 95, color: deep }) + 1
    for (const point of day.bullets) cursor += text(`- ${point}`, textX, cursor, { size: 8.5, width: 95 })
    let bottomCursor = y + cardHeight - 3
    if (roomLabel) {
      iconBeside('hotel', textX, bottomCursor, 8, forest, 4)
      text(roomLabel, textX + 7, bottomCursor, { size: 8, bold: true, color: forest, width: 88 })
      bottomCursor -= roomRows * overnightLineHeight
    }
    text(overnightLabel, textX, bottomCursor - (overnightRows - 1) * overnightLineHeight, { size: 8.3, bold: true, color: forest, width: 95 })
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
  const vehicleHeight = 73
  if (y + vehicleHeight > 266) {
    page('YOUR VEHICLE', 'Travel with your selected cab.', 'Vehicle photograph shows a reference model, not the allocated vehicle.')
    y = 74
  } else y += 8
  text(cabIncluded ? 'YOUR SELECTED VEHICLE' : 'OPTIONAL VEHICLE / NOT INCLUDED', 14, y, { size: 9, bold: true, color: gold })
  box(14, y + 6, 182, 54, pale)
  image(vehicle.image, 20, y + 12, 58, 36)
  text(vehicle.name, 84, y + 19, { size: 15, serif: true, color: forest, width: 104 })
  text(`${vehicle.seats} seats / ${vehicle.category}`, 84, y + 32, { size: 9, color: muted, width: 104 })
  text('Reference model photo. Final vehicle and luggage capacity are confirmed by AVELOF.', 84, y + 41, { size: 8, color: muted, width: 104 })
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
  const gondolaIncluded = data.packageItems.some(item => item.id === 'gondola' && item.included)
  const inclusionClosing = 'Would you like anything else included? Let us know; we are happy to add it to your package.'
  const gondolaNoteGap = gondolaIncluded ? 5 : 0
  const gondolaNoteHeight = gondolaIncluded ? 38 : 0
  const closingNoteHeight = Math.max(14, lines(inclusionClosing, 172, 8.5, true).length * 8.5 * 0.45864 + 7)
  const reservedChecklistHeight = gondolaNoteGap + gondolaNoteHeight + closingNoteHeight + 4
  let checklistFontSize = 9
  const checklistRowHeight = (index: number) => Math.max(9, ...[inclusions[index], exclusions[index]].map(item => item ? lines(item, 68, checklistFontSize).length * checklistFontSize * 0.45864 + 5 : 0))
  const checklistRows = Math.max(inclusions.length, exclusions.length)
  while (checklistFontSize > 7.5 && 78 + Array.from({ length: checklistRows }, (_, index) => checklistRowHeight(index)).reduce((sum, height) => sum + height, 0) + reservedChecklistHeight > 260) checklistFontSize -= 0.5
  if (!inclusions.length) text('No listed services included.', 19, y + 7, { size: 9, width: 75, color: muted })
  if (!exclusions.length) text('No listed exclusions.', 112, y + 7, { size: 9, width: 75, color: muted })
  for (let index = 0; index < checklistRows; index++) {
    const pair = [inclusions[index], exclusions[index]]
    const height = checklistRowHeight(index)
    if (y + height + reservedChecklistHeight > 260 && y > 78) {
      page('KNOW YOUR PACKAGE', 'Package checklist.', 'Your inclusions and exclusions, continued.')
      y = 65; checklistHeadings()
    }
    pair.forEach((item, column) => {
      const x = 14 + column * 93
      if (!(column ? exclusions : inclusions).length) return
      box(x, y, 89, height, column ? blush : pale)
      if (!item) return
      check(x + 4, y + 3, !!column)
      serviceIcon(item, x + 9, y + 2, column ? red : forest, 4.5)
      text(item, x + 16, y + 6, { size: checklistFontSize, width: 68, color: column ? red : forest })
    })
    y += height
  }
  if (y + gondolaNoteGap + gondolaNoteHeight + closingNoteHeight + 4 > 260) {
    page('KNOW YOUR PACKAGE', 'Package details.', 'Availability and customisation notes.')
    y = 65
  }
  if (gondolaIncluded) {
    y += gondolaNoteGap
    box(14, y, 182, 34, pale, 2)
    box(14, y, 1.5, 34, forest)
    text('GONDOLA AVAILABILITY', 26, y + 7, { size: 7.5, bold: true, color: forest })
    serviceIcon('Gulmarg Gondola tickets', 16, y + 5, forest, 5)
    text(`Tickets are subject to availability. Per person: Phase 1 only ${money(gondolaPhasePrices.phase1)}; Phase 1 + Phase 2 ${money(gondolaPhasePrices.phase2)}.`, 26, y + 14, { size: 8, color: ink, width: 164 })
    link('Check official Gondola availability and book', gondolaAvailabilityUrl, 26, y + 26, 164, forest, 7)
    y += 38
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
  const tileActivities = activities.filter(activity => !activity.startsWith('Gulmarg Gondola tickets'))
  const selectedItems = data.packageItems.filter(item => item.included)
  const unionAndChainIds = new Set(['pahalgam-union', 'zojila-union', 'chain-vehicle', 'sonamarg-chain'])
  const baseDraft = { ...data, packageItems: data.packageItems.map(item => unionAndChainIds.has(item.id) ? { ...item, included: false } : item) }
  const basePricing = getPackagePricing(baseDraft)
  const baseActivities = getActivityLabels(baseDraft)
  const hasActivities = selectedItems.some(item => unionAndChainIds.has(item.id))
  const selectedUnionCab = selectedItems.some(item => ['pahalgam-union', 'zojila-union'].includes(item.id))
  const selectedChainVehicle = selectedItems.some(item => ['chain-vehicle', 'sonamarg-chain'].includes(item.id))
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
    return []
  })

  const serviceWidth = 58
  let serviceFontSize = 9
  let serviceSpacing = 3.5
  const serviceHeight = (service: string) => Math.max(5.5, lines(service, serviceWidth, serviceFontSize, true).length * serviceFontSize * 0.45864 + serviceSpacing)
  const tileServices = (withActivities: boolean) => [...baseServices, ...(withActivities ? tileActivities : baseActivities.filter(activity => !activity.startsWith('Gulmarg Gondola tickets')))]
  const withExtrasHeading = [selectedUnionCab ? 'UNION CABS' : '', selectedChainVehicle ? 'CHAIN VEHICLES' : ''].filter(Boolean).join(' & ') || 'SELECTED ACTIVITIES'
  const refundNoteFontSize = 8.5
  const refundNoteHeight = Math.max(12, lines(optionalTransportNote, 162, refundNoteFontSize, true).length * refundNoteFontSize * 0.45864 + 7)
  const tileServiceHeight = (withActivities: boolean) => tileServices(withActivities).reduce((height, service) => height + serviceHeight(service), 0)
  const serviceListOffset = 17
  const refundNoteOffset = (withActivities: boolean) => Math.max(36, serviceListOffset + tileServiceHeight(withActivities) + 3)
  const tileBaseHeight = (withActivities: boolean) => Math.max(
    38,
    withActivities && (selectedUnionCab || selectedChainVehicle)
      ? refundNoteOffset(withActivities) + refundNoteHeight + 4
      : Math.max(46, serviceListOffset + tileServiceHeight(withActivities)),
  )
  const tileCount = hasActivities ? 2 : 1
  const gondolaRowHeight = gondolaActivity ? 38 : 0
  const priceAreaHeight = () => 9 + (hasActivities ? tileBaseHeight(true) + 4 : 0) + tileBaseHeight(false) + gondolaRowHeight + 4
  while (serviceFontSize > 7 && priceAreaHeight() > 190) serviceFontSize -= 0.5
  while (serviceSpacing > 1.5 && priceAreaHeight() > 190) serviceSpacing -= 0.5
  const basePriceAreaHeight = priceAreaHeight()
  const tileBottomPadding = Math.max(0, Math.min(20, (260 - 70 - basePriceAreaHeight) / tileCount))
  const tileHeight = (withActivities: boolean) => tileBaseHeight(withActivities) + tileBottomPadding
  page('YOUR PACKAGE PRICE', 'Your payment breakdown.', 'The base price excludes union cabs and chain vehicles; selected extras are itemized in the second tile.')
  y = 70
  text('YOUR PACKAGE PRICE', 14, y + 4, { size: 8, bold: true, color: forest })
  y += 9
  function priceTile(withActivities: boolean) {
    const total = withActivities ? pricing.totalWithActivities : basePricing.totalWithActivities
    const adult = withActivities ? pricing.adultWithActivities : basePricing.adultWithActivities
    const child = withActivities ? pricing.childWithActivities : basePricing.childWithActivities
    const height = tileHeight(withActivities)
    if (y + height > 260) {
      page('YOUR PACKAGE PRICE', 'Your payment breakdown.', 'Package prices with and without selected activities.')
      y = 70
    }
    box(14, y, 182, height, deep, 2)
    const pageNumber = pdf.getNumberOfPages()
    lightWatermarkRegions.set(pageNumber, [...(lightWatermarkRegions.get(pageNumber) ?? []), { x: 14, y, width: 182, height }])
    box(14, y, 182, 1.5, gold)
    text(withActivities ? `WITH ${withExtrasHeading}` : 'WITHOUT UNION CABS & CHAIN VEHICLES', 20, y + 7, { size: 7, bold: true, color: yellow, width: 102 })
    const price = (value: number, position: number, size: number) => {
      const label = money(Math.round(value))
      while (size > 6 && lines(label, 38, size, true).length > 1) size -= 0.5
      text(label, 20, position, { size, bold: true, color: white })
    }
    if (distribution.numAdults) {
      price(adult, y + 16, 13)
      text('per adult', 20, y + 21, { size: 7, color: white })
    }
    if (distribution.numChildren) {
      const childY = distribution.numAdults ? y + 29 : y + 16
      price(child, childY, 12)
      text('per child', 20, childY + 5, { size: 7, color: white })
    }
    box(129, y + 5, 61, 28, yellow, 2)
    text('PACKAGE TOTAL', 134, y + 11, { size: 6.5, bold: true, color: deep, width: 51 })
    text(money(Math.round(total)), 134, y + 20, { size: 12, bold: true, color: deep })
    text(`${data.advancePercent}% advance / ${100 - data.advancePercent}% after the trip`, 134, y + 27, { size: 6, color: deep, width: 51 })
    let serviceY = y + serviceListOffset
    for (const service of tileServices(withActivities)) {
      const iconCenter = /shikara|boat/i.test(service) ? 3.4 / 5 * 4.5 : 4.5 / 2
      serviceIcon(service, 61, serviceY - serviceFontSize * 0.3528 * 0.72 / 2 - iconCenter, yellow, 4.5)
      text(service, 67, serviceY, { size: serviceFontSize, bold: true, color: white, width: serviceWidth })
      serviceY += serviceHeight(service)
    }
    if (withActivities && (selectedUnionCab || selectedChainVehicle)) {
      const noteY = y + refundNoteOffset(withActivities)
      box(20, noteY, 170, refundNoteHeight, yellow, 1)
      text(optionalTransportNote, 24, noteY + 5, { size: refundNoteFontSize, bold: true, color: deep, width: 162 })
    }
    y += height + 4
  }
  priceTile(false)
  if (hasActivities) priceTile(true)
  if (gondolaActivity) {
    if (y + gondolaRowHeight > 260) {
      page('YOUR PACKAGE PRICE', 'Your payment breakdown.', 'Gulmarg Gondola ticket details.')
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
  box(14, 177, 182, 40, forest, 2)
  const contacts = [
    { kind: 'phone', label: itineraryContact.phone, url: `tel:${business.phone.replace(/[^\d+]/g, '')}` },
    { kind: 'email', label: business.email, url: `mailto:${business.email}` },
    { kind: 'website', label: 'avelof.in', url: business.website },
    { kind: 'instagram', label: business.instagramHandle, url: business.instagram },
  ] as const
  contacts.forEach((contact, index) => {
    const x = 20 + index % 2 * 91, y = 189 + Math.floor(index / 2) * 18
    if (contact.kind === 'phone') text(itineraryContact.name, x + 9, y - 6, { size: 8, bold: true, color: yellow })
    contactIcon(contact.kind, x, y - 3.5)
    link(contact.label, contact.url, x + 9, y, 70, white, 10.5)
  })
  box(14, 225, 182, 38, forest, 2)
  text('STAY CONNECTED', 20, 233, { size: 7.5, bold: true, color: yellow })
  text('Follow our journey.', 20, 244, { size: 19, serif: true, color: white })
  link(`Instagram: ${business.instagramHandle}`, business.instagram, 20, 254, 85, yellow, 10)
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
      pdf.setFontSize(46)
      pdf.text('www.avelof.in', 105, 148.5, { align: 'center', angle: 32 })
      pdf.restoreGraphicsState()
    }
    if (n > 1 && n < pageCount) {
      watermark(forest, 0.16)
      for (const region of lightWatermarkRegions.get(n) ?? []) {
        pdf.saveGraphicsState()
        pdf.rect(region.x, region.y, region.width, region.height, null); pdf.clip(); pdf.discardPath()
        watermark(white, 0.3)
        pdf.restoreGraphicsState()
      }
    }
    if (n === paymentPageNumber) drawQr(upiUrl, 22, 88, 59)
    const color = n === 1 || n === pageCount ? white : muted
    rule(14, 274, 182, n === pageCount ? gold : pale)
    text(itineraryContact.name, 22, 280, { size: 7, bold: true, color })
    contacts.forEach((contact, index) => {
      const x = [14, 64, 117, 157][index]
      const iconCenterY = 284.9
      contactIcon(contact.kind, x, iconCenterY - (contact.kind === 'phone' ? 2.7 : 2), color)
      link(contact.label, contact.url, x + 8, 286, [40, 43, 30, 31][index], color, 8)
    })
    text(`${n} / ${pageCount}`, 196, 294, { size: 7, color, align: 'right' })
  }
  return pdf
}
