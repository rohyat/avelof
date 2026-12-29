import { z } from 'zod'

export const itineraryPaymentSchema = z.object({
  accountName: z.string().trim().min(1).max(80),
  bankName: z.string().trim().min(1).max(50),
  accountNumber: z.string().regex(/^\d{6,34}$/),
  ifsc: z.string().regex(/^[A-Z]{4}0[A-Z0-9]{6}$/),
  upiId: z.string().regex(/^[\w.-]+@[\w.-]+$/).max(100),
}).strict()

export type ItineraryPayment = z.infer<typeof itineraryPaymentSchema>

export function itineraryUpiUrl(payment: ItineraryPayment) {
  const { upiId, accountName } = itineraryPaymentSchema.parse(payment)
  const params = new URLSearchParams({ pa: upiId, pn: accountName, cu: 'INR' })
  return `upi://pay?${params.toString()}`
}

let cachedPayment: ItineraryPayment | null = null

export async function loadItineraryPayment(signal?: AbortSignal): Promise<ItineraryPayment> {
  if (cachedPayment) return cachedPayment
  const response = await fetch('/api/itinerary-payment', { signal, cache: 'no-store' })
  if (response.status === 401) throw new Error('Could not load itinerary payment details. Your admin session has expired; sign in again and retry the preview.')
  if (response.status === 503) throw new Error('Could not load itinerary payment details. Check the ITINERARY_PAYMENT_DETAILS Cloudflare secret, redeploy if needed, and retry the preview.')
  if (!response.ok) throw new Error(`Could not load itinerary payment details (HTTP ${response.status}). Retry the preview.`)
  cachedPayment = itineraryPaymentSchema.parse(await response.json())
  return cachedPayment
}
