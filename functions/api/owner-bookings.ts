import { z } from 'zod'
import { ownerBookingCreateSchema, ownerBookingFieldsSchema, ownerBookingRecordSchema, ownerBookingUpdateSchema } from '../../src/services/ownerBookingSchema.ts'
import { bookingSummary, partnerTotals } from '../../src/services/ownerBookingMoney.ts'
import { hasBookingUnlock, hasPdfUnlock, isAdmin, privateReply, sameOrigin } from '../_lib/enquiryAccess.ts'
import type { AccessEnv } from '../_lib/enquiryAccess.ts'
import { limitedBody } from '../_lib/hotelRegistration.ts'

const listSchema = z.object({ action: z.literal('list'), page: z.number().int().min(1).max(10000), search: z.string().trim().max(100), date: z.union([z.literal(''), z.iso.date()]), today: z.iso.date() }).strict()
const exportSchema = z.object({ action: z.literal('export'), search: z.string().trim().max(100), date: z.union([z.literal(''), z.iso.date()]), id: z.uuidv4().optional(), format: z.enum(['excel', 'pdf']).optional() }).strict()
const columns = 'id, details, version, created_at AS createdAt, updated_at AS updatedAt'
type Row = { id: string; details: string; version: number; createdAt: string; updatedAt: string }

function record(row: Row) {
  return ownerBookingRecordSchema.parse({ ...JSON.parse(row.details), id: row.id, version: row.version, createdAt: row.createdAt, updatedAt: row.updatedAt })
}

export const onRequest: PagesFunction<AccessEnv> = async ({ request, env }) => {
  const url = new URL(request.url)
  if (url.protocol !== 'https:' && url.hostname !== 'localhost' && url.hostname !== '127.0.0.1') return privateReply({ error: 'HTTPS required.' }, 403)
  if (!await isAdmin(request, env)) return privateReply({ error: 'Please sign in.' }, 401)
  if (!await hasBookingUnlock(request, env)) return privateReply({ error: 'Confirm your owner access code to open bookings.', unlockRequired: true }, 403)
  if (!['POST', 'PATCH'].includes(request.method)) return privateReply({ error: 'Method not allowed.' }, 405, { Allow: 'POST, PATCH' })
  if (!sameOrigin(request)) return privateReply({ error: 'Origin not allowed.' }, 403)
  if (!env.DB) return privateReply({ error: 'Booking storage is unavailable.' }, 503)
  if (request.headers.get('Content-Type')?.split(';')[0] !== 'application/json') return privateReply({ error: 'JSON required.' }, 415)
  try {
    const bytes = await limitedBody(request, 32768)
    if (bytes === null) return privateReply({ error: 'Booking details are too large.' }, 413)
    let input: unknown
    try { input = JSON.parse(new TextDecoder().decode(bytes)) } catch { return privateReply({ error: 'Invalid booking details.' }, 400) }
    const DB = env.DB
    if (request.method === 'POST') {
      const exporting = exportSchema.safeParse(input)
      if (exporting.success) {
        const { search, date, id, format } = exporting.data
        if (format === 'pdf' && !await hasPdfUnlock(request, env)) return privateReply({ error: 'Enter your PDF code to download PDFs.', pdfUnlockRequired: true }, 423)
        const where = `WHERE (? = '' OR (start_date <= ? AND end_date >= ?)) AND (? = '' OR instr(lower(booking_reference), lower(?)) > 0 OR instr(lower(json_extract(details, '$.guestName')), lower(?)) > 0 OR instr(json_extract(details, '$.phone'), ?) > 0) AND (? = '' OR id = ?)`
        const rows = await DB.prepare(`SELECT ${columns} FROM owner_bookings ${where} ORDER BY start_date DESC, id DESC`).bind(date, date, date, search, search, search, search, id ?? '', id ?? '').all<Row>()
        if (id && !rows.results.length) return privateReply({ error: 'This booking is no longer available. Refresh before exporting.' }, 404)
        return privateReply({ bookings: rows.results.map(record) })
      }
      const listing = listSchema.safeParse(input)
      if (listing.success) {
        const { page, search, date, today } = listing.data
        const where = `WHERE (? = '' OR (start_date <= ? AND end_date >= ?)) AND (? = '' OR instr(lower(booking_reference), lower(?)) > 0 OR instr(lower(json_extract(details, '$.guestName')), lower(?)) > 0 OR instr(json_extract(details, '$.phone'), ?) > 0)`
        const params = [date, date, date, search, search, search, search]
        // Running (0) first, then confirmed (1), then closed (2); closed bookings newest first.
        const order = `ORDER BY CASE WHEN ? < start_date THEN 1 WHEN ? <= end_date THEN 0 ELSE 2 END, CASE WHEN ? > end_date THEN start_date END DESC, start_date ASC, id DESC`
        const count = await DB.prepare(`SELECT count(*) AS total FROM owner_bookings ${where}`).bind(...params).first<{ total: number }>()
        const rows = await DB.prepare(`SELECT ${columns} FROM owner_bookings ${where} ${order} LIMIT 25 OFFSET ?`).bind(...params, today, today, today, (page - 1) * 25).all<Row>()
        const everything = await DB.prepare('SELECT details FROM owner_bookings').all<{ details: string }>()
        const allBookings = everything.results.map(row => ownerBookingFieldsSchema.parse(JSON.parse(row.details)))
        return privateReply({ bookings: rows.results.map(record), total: count?.total ?? 0, page, pageSize: 25, summary: bookingSummary(allBookings), partners: partnerTotals(allBookings, today) })
      }
      const parsed = ownerBookingCreateSchema.safeParse(input)
      if (!parsed.success) return privateReply({ error: parsed.error.issues.map(issue => issue.message).join(' ') }, 400)
      const { id, ...fields } = parsed.data
      const details = JSON.stringify(fields)
      const inserted = await DB.prepare(`INSERT INTO owner_bookings (id, booking_reference, start_date, end_date, details) VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING RETURNING ${columns}`).bind(id, fields.reference, fields.startDate, fields.endDate, details).first<Row>()
      if (inserted) return privateReply({ booking: record(inserted) }, 201)
      const existing = await DB.prepare(`SELECT ${columns} FROM owner_bookings WHERE id = ?`).bind(id).first<Row>()
      if (existing && existing.version === 0 && existing.details === details) return privateReply({ booking: record(existing) })
      return privateReply({ error: 'This booking ID already exists or this record has changed. Refresh before saving.' }, 409)
    }
    const parsed = ownerBookingUpdateSchema.safeParse(input)
    if (!parsed.success) return privateReply({ error: parsed.error.issues.map(issue => issue.message).join(' ') }, 400)
    const { id, version, ...fields } = parsed.data
    const duplicate = await DB.prepare('SELECT id FROM owner_bookings WHERE booking_reference = ? COLLATE NOCASE AND id <> ?').bind(fields.reference, id).first()
    if (duplicate) return privateReply({ error: 'This booking ID is already in use.' }, 409)
    const details = JSON.stringify(fields)
    const row = await DB.prepare(`UPDATE owner_bookings SET booking_reference = ?, start_date = ?, end_date = ?, details = ?, version = version + 1, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ? AND version = ? RETURNING ${columns}`).bind(fields.reference, fields.startDate, fields.endDate, details, id, version).first<Row>()
    if (row) return privateReply({ booking: record(row) })
    const existing = await DB.prepare(`SELECT ${columns} FROM owner_bookings WHERE id = ?`).bind(id).first<Row>()
    if (existing && existing.version === version + 1 && existing.details === details) return privateReply({ booking: record(existing) })
    return privateReply({ error: 'This booking changed. Refresh before saving.' }, 409)
  } catch (error) {
    console.error('Owner booking request failed', error)
    return privateReply({ error: 'The booking request could not be confirmed. Please try again.' }, 503)
  }
}
