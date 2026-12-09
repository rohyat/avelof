import { isAdmin, privateReply } from '../_lib/enquiryAccess.ts'
import type { AccessEnv } from '../_lib/enquiryAccess.ts'
import { itineraryPaymentSchema } from '../../src/services/itineraryPayment.ts'

interface PaymentEnv extends AccessEnv {
  ITINERARY_PAYMENT_DETAILS?: string
}

export const onRequest: PagesFunction<PaymentEnv> = async ({ request, env }) => {
  if (!await isAdmin(request, env)) return privateReply({ error: 'Please sign in to use the itinerary builder.' }, 401)
  if (request.method !== 'GET') return privateReply({ error: 'Method not allowed.' }, 405, { Allow: 'GET' })
  if (!env.ITINERARY_PAYMENT_DETAILS) return privateReply({ error: 'Itinerary payment details are not configured.' }, 503)
  let value: unknown
  try {
    value = JSON.parse(env.ITINERARY_PAYMENT_DETAILS)
  } catch {
    return privateReply({ error: 'Itinerary payment details are incorrectly configured.' }, 503)
  }
  const result = itineraryPaymentSchema.safeParse(value)
  if (!result.success) return privateReply({ error: 'Itinerary payment details are incorrectly configured.' }, 503)
  return privateReply(result.data)
}
