import { z } from 'zod'
import { guestCreateSchema, guestRecordSchema, guestUpdateSchema } from '../../src/services/guestSchema.ts'
import { isAdmin, privateReply, sameOrigin } from '../_lib/enquiryAccess.ts'
import type { AccessEnv } from '../_lib/enquiryAccess.ts'
import { limitedBody } from '../_lib/hotelRegistration.ts'

const columns = 'id, name, phone, start_date AS startDate, end_date AS endDate, days, people, price_per_person AS pricePerPerson, tickets_booked AS ticketsBooked, comment, version, created_at AS createdAt, updated_at AS updatedAt, last_called_at AS lastCalledAt'
const listSchema = z.object({ action: z.literal('list'), page: z.number().int().min(1).max(10000), search: z.string().trim().max(60) }).strict()
const callSchema = z.object({ action: z.literal('call'), id: z.uuidv4() }).strict()
const createSchema = guestCreateSchema.extend({ action: z.literal('create') }).strict()
const deleteSchema = z.union([
  z.object({ id: z.uuidv4(), version: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER) }).strict(),
  z.object({ reset: z.literal(true) }).strict(),
])

export const onRequest: PagesFunction<AccessEnv> = async ({ request, env }) => {
  const url = new URL(request.url)
  if (url.protocol !== 'https:' && url.hostname !== 'localhost' && url.hostname !== '127.0.0.1') return privateReply({ error: 'HTTPS required.' }, 403)
  if (!await isAdmin(request, env)) return privateReply({ error: 'Please sign in.' }, 401)
  if (!['POST', 'PATCH', 'DELETE'].includes(request.method)) return privateReply({ error: 'Method not allowed.' }, 405, { Allow: 'POST, PATCH, DELETE' })
  if (!sameOrigin(request)) return privateReply({ error: 'Origin not allowed.' }, 403)
  if (!env.DB) return privateReply({ error: 'Guest storage is unavailable.' }, 503)
  if (request.headers.get('Content-Type')?.split(';')[0] !== 'application/json') return privateReply({ error: 'JSON required.' }, 415)
  try {
    const bytes = await limitedBody(request, 8192)
    if (bytes === null) return privateReply({ error: 'Guest details are too large.' }, 413)
    let input: unknown
    try { input = JSON.parse(new TextDecoder().decode(bytes)) } catch { return privateReply({ error: 'Invalid guest details.' }, 400) }
    const DB = env.DB
    if (request.method === 'POST') {
      const listing = listSchema.safeParse(input)
      if (listing.success) {
        const { page, search } = listing.data
        const where = 'WHERE instr(lower(name), lower(?)) > 0 OR instr(phone, ?) > 0'
        const total = await DB.prepare(`SELECT count(*) AS total FROM guest_management ${where}`).bind(search, search).first<{ total: number }>()
        const rows = await DB.prepare(`SELECT ${columns} FROM guest_management ${where} ORDER BY CASE WHEN tickets_booked = 'yes' THEN 0 ELSE 1 END, last_called_at DESC, updated_at DESC, id DESC LIMIT 25 OFFSET ?`).bind(search, search, (page - 1) * 25).all()
        return privateReply({ guests: rows.results.map(row => guestRecordSchema.parse(row)), total: total?.total ?? 0, page, pageSize: 25 })
      }
      const called = callSchema.safeParse(input)
      if (called.success) {
        const row = await DB.prepare(`UPDATE guest_management SET last_called_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ? RETURNING ${columns}`).bind(called.data.id).first()
        return row ? privateReply({ guest: guestRecordSchema.parse(row) }) : privateReply({ error: 'This guest was deleted. Refresh the list.' }, 409)
      }
      const parsed = createSchema.safeParse(input)
      if (!parsed.success) return privateReply({ error: 'Check the guest name, phone, trip details and price.' }, 400)
      const { id, name, phone, startDate, endDate, days, people, pricePerPerson, ticketsBooked, comment } = parsed.data
      const inserted = await DB.prepare(`INSERT INTO guest_management (id, name, phone, start_date, end_date, days, people, price_per_person, tickets_booked, comment) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING RETURNING ${columns}`)
        .bind(id, name, phone, startDate, endDate, days, people, pricePerPerson, ticketsBooked, comment).first()
      const existing = inserted ?? await DB.prepare(`SELECT ${columns} FROM guest_management WHERE id = ?`).bind(id).first()
      if (!existing) return privateReply({ error: 'Guest save could not be confirmed.' }, 503)
      const guest = guestRecordSchema.parse(existing)
      if (!inserted && (guest.version !== 0 || guest.name !== name || guest.phone !== phone || guest.startDate !== startDate || guest.endDate !== endDate || guest.days !== days || guest.people !== people || guest.pricePerPerson !== pricePerPerson || guest.ticketsBooked !== ticketsBooked || guest.comment !== comment)) return privateReply({ error: 'This guest record changed. Refresh before saving.' }, 409)
      return privateReply({ guest }, inserted ? 201 : 200)
    }
    if (request.method === 'PATCH') {
      const parsed = guestUpdateSchema.safeParse(input)
      if (!parsed.success) return privateReply({ error: 'Check the guest details.' }, 400)
      const { id, version, name, phone, startDate, endDate, days, people, pricePerPerson, ticketsBooked, comment } = parsed.data
      const row = await DB.prepare(`UPDATE guest_management SET name = ?, phone = ?, start_date = ?, end_date = ?, days = ?, people = ?, price_per_person = ?, tickets_booked = ?, comment = ?, version = version + 1, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ? AND version = ? RETURNING ${columns}`)
        .bind(name, phone, startDate, endDate, days, people, pricePerPerson, ticketsBooked, comment, id, version).first()
      return row ? privateReply({ guest: guestRecordSchema.parse(row) }) : privateReply({ error: 'This guest changed or was deleted. Refresh before saving.' }, 409)
    }
    const parsed = deleteSchema.safeParse(input)
    if (!parsed.success) return privateReply({ error: 'Invalid guest deletion.' }, 400)
    if ('reset' in parsed.data) {
      await DB.prepare('DELETE FROM guest_management').bind().run()
      return privateReply({ reset: true })
    }
    const deleted = await DB.prepare('DELETE FROM guest_management WHERE id = ? AND version = ? RETURNING id').bind(parsed.data.id, parsed.data.version).first()
    return deleted ? privateReply({ deleted: true }) : privateReply({ error: 'This guest changed or was deleted. Refresh before deleting.' }, 409)
  } catch (error) {
    console.error('Guest management request failed', error)
    return privateReply({ error: 'The guest request could not be confirmed. Please try again.' }, 503)
  }
}