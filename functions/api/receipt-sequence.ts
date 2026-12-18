import { isAdmin, privateReply, sameOrigin } from '../_lib/enquiryAccess.ts'
import type { AccessEnv } from '../_lib/enquiryAccess.ts'
import { receiptSequenceResultSchema } from '../../src/services/receiptSequence.ts'
import { limitedBody } from '../_lib/hotelRegistration.ts'

export const onRequest: PagesFunction<AccessEnv> = async ({ request, env }) => {
  if (!['GET', 'POST', 'PATCH'].includes(request.method)) return privateReply({ error: 'Method not allowed.' }, 405, { Allow: 'GET, POST, PATCH' })
  if (request.method !== 'GET' && !sameOrigin(request)) return privateReply({ error: 'Origin not allowed.' }, 403)
  try {
    if (!await isAdmin(request, env)) return privateReply({ error: 'Please sign in to generate payment receipts.' }, 401)
    if (!env.DB) return privateReply({ error: 'Receipt numbering is unavailable. Please try again later.' }, 503)
    if (request.method === 'PATCH') {
      let body: unknown
      try { body = await request.json() } catch { return privateReply({ error: 'Enter a valid next receipt number.' }, 400) }
      const parsed = receiptSequenceResultSchema.safeParse(body)
      if (!parsed.success) return privateReply({ error: 'Enter a valid next receipt number.' }, 400)
      const row = await env.DB.prepare(
        'UPDATE payment_receipt_sequence SET last_number = ? - 1 WHERE id = 1 AND last_number < ? - 1 RETURNING last_number + 1 AS sequence',
      ).bind(parsed.data.sequence, parsed.data.sequence).first()
      if (!row) return privateReply({ error: 'The next number must be higher than the current shared next number. Refresh and try again.' }, 409)
      return privateReply(receiptSequenceResultSchema.parse(row))
    }
    if (request.method === 'POST') {
      const bytes = request.body === null ? new Uint8Array() : await limitedBody(request, 1024)
      if (bytes === null) return privateReply({ error: 'Receipt number request is too large.' }, 413)
      if (bytes.length > 0) {
        if (request.headers.get('Content-Type')?.split(';')[0] !== 'application/json') return privateReply({ error: 'JSON required.' }, 415)
        let body: unknown
        try { body = JSON.parse(new TextDecoder().decode(bytes)) } catch { return privateReply({ error: 'Enter a valid receipt number.' }, 400) }
        const parsed = receiptSequenceResultSchema.safeParse(body)
        if (!parsed.success) return privateReply({ error: 'Enter a valid receipt number.' }, 400)
        const row = await env.DB.prepare('UPDATE payment_receipt_sequence SET last_number = ? WHERE id = 1 AND last_number < ? RETURNING last_number AS sequence')
          .bind(parsed.data.sequence, parsed.data.sequence).first()
        if (!row) return privateReply({ error: 'This receipt number is already used or below the next available number. Choose a higher number.' }, 409)
        return privateReply(receiptSequenceResultSchema.parse(row))
      }
    }
    const row = await env.DB.prepare(request.method === 'GET'
      ? 'SELECT last_number + 1 AS sequence FROM payment_receipt_sequence WHERE id = 1 AND last_number < 9007199254740991'
      : 'UPDATE payment_receipt_sequence SET last_number = last_number + 1 WHERE id = 1 AND last_number < 9007199254740991 RETURNING last_number AS sequence',
    ).first()
    return privateReply(receiptSequenceResultSchema.parse(row))
  } catch (error) {
    console.error('Receipt number reservation failed', error)
    return privateReply({ error: 'Could not confirm a unique receipt number. Please retry; a reserved number may have been skipped.' }, 503)
  }
}
