import { isAdmin, privateReply, sameOrigin } from '../_lib/enquiryAccess.ts'
import type { AccessEnv } from '../_lib/enquiryAccess.ts'
import { receiptSequenceResultSchema } from '../../src/services/receiptSequence.ts'

export const onRequest: PagesFunction<AccessEnv> = async ({ request, env }) => {
  if (request.method !== 'GET' && request.method !== 'POST') return privateReply({ error: 'Method not allowed.' }, 405, { Allow: 'GET, POST' })
  if (request.method === 'POST' && !sameOrigin(request)) return privateReply({ error: 'Origin not allowed.' }, 403)
  try {
    if (!await isAdmin(request, env)) return privateReply({ error: 'Please sign in to generate payment receipts.' }, 401)
    if (!env.DB) return privateReply({ error: 'Receipt numbering is unavailable. Please try again later.' }, 503)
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
