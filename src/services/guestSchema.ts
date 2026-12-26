import { z } from 'zod'
import { indianPhoneNumber } from './phoneNumbers.ts'

export const guestFieldsSchema = z.object({
  name: z.string().trim().min(1).max(60),
  phone: z.string().trim().max(30).transform(indianPhoneNumber).refine(Boolean, 'Enter 10 digits, with or without +91. Spaces are allowed.'),
  startDate: z.union([z.literal(''), z.iso.date()]),
  endDate: z.union([z.literal(''), z.iso.date()]),
  ticketsBooked: z.enum(['yes', 'not-sure']),
  days: z.number().int().min(2).max(15),
  people: z.number().int().min(1).max(100),
  pricePerPerson: z.number().min(0).max(10000000).refine(value => Math.abs(value * 100 - Math.round(value * 100)) < 0.00001, 'Price per person can have at most two decimal places.'),
  comment: z.string().trim().max(1000),
}).strict()

export const guestCreateSchema = guestFieldsSchema.extend({ id: z.uuidv4().toLowerCase() }).strict()
export const guestUpdateSchema = guestCreateSchema.extend({ version: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER) }).strict()
export const guestRecordSchema = guestUpdateSchema.extend({ createdAt: z.string(), updatedAt: z.string(), lastCalledAt: z.string() }).strict()
export type GuestFields = z.infer<typeof guestFieldsSchema>
export type GuestRecord = z.infer<typeof guestRecordSchema>