import { z } from 'zod'

export const receiptSequenceResultSchema = z.object({
  sequence: z.number().int().min(1052).max(Number.MAX_SAFE_INTEGER),
}).strict()

export function receiptNumberFor(year: number, sequence: number) {
  z.number().int().min(0).max(9999).parse(year)
  z.number().int().min(1050).max(Number.MAX_SAFE_INTEGER).parse(sequence)
  return `AVELOF-${year}-${sequence}`
}
