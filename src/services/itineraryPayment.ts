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

export async function loadItineraryPayment(signal?: AbortSignal): Promise<ItineraryPayment> {
  const response = await fetch('/api/itinerary-payment', { signal, cache: 'no-store' })
  if (!response.ok) throw new Error('Could not load itinerary payment details. Check your admin session and payment configuration, then retry.')
  return itineraryPaymentSchema.parse(await response.json())
}
