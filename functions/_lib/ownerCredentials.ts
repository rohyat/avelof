import { storedOwnerCredential, verifyAdminPassword } from './enquiryAccess.ts'
import type { AccessEnv } from './enquiryAccess.ts'

export type CredentialKey = 'username' | 'password' | 'bookings' | 'pdf' | 'session_epoch'

const encoder = new TextEncoder()
const iterations = 100000

export function normalizeUsername(value: string) {
  return value.trim().toLowerCase().replace(/\s+/g, ' ')
}

export async function hashCredential(value: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const key = await crypto.subtle.importKey('raw', encoder.encode(value), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256)
  const saltHex = Array.from(salt, (byte) => byte.toString(16).padStart(2, '0')).join('')
  const hashHex = Array.from(new Uint8Array(bits), (byte) => byte.toString(16).padStart(2, '0')).join('')
  return `pbkdf2_sha256$${iterations}$${saltHex}$${hashHex}`
}

export function storedCredential(database: D1Database | undefined, key: CredentialKey) {
  return storedOwnerCredential(database, key)
}

export async function setCredential(database: D1Database, key: CredentialKey, value: string) {
  await database.prepare('INSERT INTO owner_credentials (credential_key, credential_value, updated_at) VALUES (?, ?, strftime(\'%Y-%m-%dT%H:%M:%fZ\', \'now\')) ON CONFLICT (credential_key) DO UPDATE SET credential_value = excluded.credential_value, updated_at = excluded.updated_at')
    .bind(key, value).run()
}

export async function sessionEpoch(env: AccessEnv) {
  return (await storedCredential(env.DB, 'session_epoch')) ?? '0'
}

export async function effectivePasswordHash(env: AccessEnv) {
  return (await storedCredential(env.DB, 'password')) ?? env.ENQUIRY_ADMIN_CODE_HASH ?? ''
}

export async function effectiveBookingsHash(env: AccessEnv) {
  return (await storedCredential(env.DB, 'bookings')) ?? env.ENQUIRY_BOOKINGS_CODE_HASH ?? ''
}

export async function effectivePdfHash(env: AccessEnv) {
  return (await storedCredential(env.DB, 'pdf')) ?? env.ENQUIRY_PDF_CODE_HASH ?? ''
}

export async function usernameMatches(env: AccessEnv, username: string, fallback: (value: string) => boolean) {
  const stored = await storedCredential(env.DB, 'username')
  if (!stored) return fallback(username)
  return verifyAdminPassword(normalizeUsername(username), stored)
}

export async function changeCredential(database: D1Database, key: Exclude<CredentialKey, 'session_epoch'>, value: string) {
  await setCredential(database, key, await hashCredential(value))
  if (key === 'username' || key === 'password') await bumpSessionEpoch(database)
}

async function bumpSessionEpoch(database: D1Database) {
  const current = Number(await storedCredential(database, 'session_epoch') ?? '0')
  await setCredential(database, 'session_epoch', String(current + 1))
}
