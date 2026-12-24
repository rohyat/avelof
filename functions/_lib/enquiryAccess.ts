import { business } from '../../src/config.ts'
import { indianPhoneNumber } from '../../src/services/phoneNumbers.ts'
import { validTotpSecret } from './adminTotp.ts'

export interface AccessEnv {
  DB?: D1Database
  ENQUIRY_ACCESS_SECRET?: string
  ENQUIRY_ADMIN_CODE_HASH?: string
  ENQUIRY_BOOKINGS_CODE_HASH?: string
  ENQUIRY_PDF_CODE_HASH?: string
  ENQUIRY_ADMIN_TOTP_SECRET?: string
  ENQUIRY_VAPID_PUBLIC_KEY?: string
  ENQUIRY_VAPID_PRIVATE_KEY?: string
  ENQUIRY_VAPID_SUBJECT?: string
}

const encoder = new TextEncoder()
const sessionLifetime = 1800

export function privateReply(body: Record<string, unknown>, status = 200, headers: Record<string, string> = {}) {
  return Response.json(body, { status, headers: {
    'Cache-Control': 'private, no-store',
    'Vary': 'Cookie',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
    ...headers,
  } })
}

export async function hashText(value: string) {
  const hash = await crypto.subtle.digest('SHA-256', encoder.encode(value))
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

export function phoneCandidates(value: string) {
  const national = indianPhoneNumber(value)
  return national ? [national, `91${national}`] : []
}

export function correctAdminUsername(value: string) {
  return phoneCandidates(value).includes(business.phone.replace(/\D/g, ''))
}

export function validAdminHash(value: string) {
  return /^[a-f0-9]{64}$/.test(value) || /^pbkdf2_sha256\$100000\$[a-f0-9]{32}\$[a-f0-9]{64}$/.test(value)
}

export async function verifyAdminPassword(password: string, encoded: string) {
  if (/^[a-f0-9]{64}$/.test(encoded)) return /^\d{48}$/.test(password) && equalHashes(await hashText(password), encoded)
  const match = /^pbkdf2_sha256\$100000\$([a-f0-9]{32})\$([a-f0-9]{64})$/.exec(encoded)
  if (!match) return false
  const salt = Uint8Array.from(match[1].match(/../g)!, (byte) => Number.parseInt(byte, 16))
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 100000 }, key, 256)
  const hash = Array.from(new Uint8Array(bits), (byte) => byte.toString(16).padStart(2, '0')).join('')
  return equalHashes(hash, match[2])
}

async function signingKey(secret: string) {
  return crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify'])
}

export async function customerAccessCode(secret: string, reference: string) {
  const signature = await crypto.subtle.sign('HMAC', await signingKey(secret), encoder.encode(`customer:${reference}`))
  return Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

export function equalHashes(first: string, second: string) {
  if (first.length !== second.length) return false
  let difference = 0
  for (let index = 0; index < first.length; index++) difference |= first.charCodeAt(index) ^ second.charCodeAt(index)
  return difference === 0
}

export function sameOrigin(request: Request) {
  return request.headers.get('Origin') === new URL(request.url).origin && request.headers.get('Sec-Fetch-Site') !== 'cross-site'
}

export function accessConfigured(env: AccessEnv) {
  return Boolean(env.ENQUIRY_ACCESS_SECRET && env.ENQUIRY_ACCESS_SECRET.length >= 32)
}

function cookieName(request: Request) {
  return new URL(request.url).protocol === 'https:' ? '__Host-avelof_admin' : 'avelof_admin_local'
}

export function adminCookie(request: Request, token: string, clear = false) {
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : ''
  return `${cookieName(request)}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${clear ? 0 : sessionLifetime}${secure}`
}

export async function createAdminSession(env: AccessEnv) {
  if (env.ENQUIRY_ADMIN_TOTP_SECRET !== undefined && !validTotpSecret(env.ENQUIRY_ADMIN_TOTP_SECRET)) throw new Error('Invalid authenticator configuration.')
  const expires = Math.floor(Date.now() / 1000) + sessionLifetime
  const payload = `v1.${expires}.${crypto.randomUUID()}`
  const signature = await crypto.subtle.sign('HMAC', await signingKey(await adminSigningSecret(env)), encoder.encode(payload))
  const encoded = btoa(String.fromCharCode(...new Uint8Array(signature))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')
  return `${payload}.${encoded}`
}

export async function isAdmin(request: Request, env: AccessEnv) {
  if (!accessConfigured(env) || !validAdminHash(env.ENQUIRY_ADMIN_CODE_HASH ?? '')) return false
  if (env.ENQUIRY_ADMIN_TOTP_SECRET !== undefined && !validTotpSecret(env.ENQUIRY_ADMIN_TOTP_SECRET)) return false
  const token = request.headers.get('Cookie')?.split(';').map((cookie) => cookie.trim()).find((cookie) => cookie.startsWith(`${cookieName(request)}=`))?.split('=').slice(1).join('=')
  if (!token || token.length > 256) return false
  const [version, expiry, nonce, signature, extra] = token.split('.')
  const expires = Number(expiry)
  const now = Math.floor(Date.now() / 1000)
  if (extra || version !== 'v1' || !Number.isInteger(expires) || expires <= now || expires > now + sessionLifetime || !/^[a-f0-9-]{36}$/.test(nonce ?? '') || !/^[A-Za-z0-9_-]{43}$/.test(signature ?? '')) return false
  try {
    const bytes = Uint8Array.from(atob(signature.replaceAll('-', '+').replaceAll('_', '/') + '='), (character) => character.charCodeAt(0))
    return await crypto.subtle.verify('HMAC', await signingKey(await adminSigningSecret(env)), bytes, encoder.encode(`${version}.${expiry}.${nonce}`))
  } catch {
    return false
  }
}

const unlockLifetime = 600
export type UnlockScope = 'bookings' | 'pdf'
const unlockVersion: Record<UnlockScope, string> = { bookings: 'v1b', pdf: 'v1p' }

function unlockCookieName(request: Request, scope: UnlockScope) {
  return new URL(request.url).protocol === 'https:' ? `__Host-avelof_${scope}` : `avelof_${scope}_local`
}

export function unlockCookie(request: Request, scope: UnlockScope, token: string, clear = false) {
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : ''
  return `${unlockCookieName(request, scope)}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${clear ? 0 : unlockLifetime}${secure}`
}

export function bookingUnlockCookie(request: Request, token: string, clear = false) {
  return unlockCookie(request, 'bookings', token, clear)
}

async function unlockSigningKey(env: AccessEnv, scope: UnlockScope) {
  const material = scope === 'bookings'
    ? (await storedOwnerCredential(env.DB, 'bookings')) ?? env.ENQUIRY_BOOKINGS_CODE_HASH ?? ''
    : (await storedOwnerCredential(env.DB, 'pdf')) ?? ''
  return signingKey(`${await adminSigningSecret(env)}:${scope}:${material}`)
}

export async function createUnlock(env: AccessEnv, scope: UnlockScope) {
  const expires = Math.floor(Date.now() / 1000) + unlockLifetime
  const payload = `${unlockVersion[scope]}.${expires}.${crypto.randomUUID()}`
  const signature = await crypto.subtle.sign('HMAC', await unlockSigningKey(env, scope), encoder.encode(payload))
  const encoded = btoa(String.fromCharCode(...new Uint8Array(signature))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')
  return `${payload}.${encoded}`
}

export function createBookingUnlock(env: AccessEnv) {
  return createUnlock(env, 'bookings')
}

export async function hasUnlock(request: Request, env: AccessEnv, scope: UnlockScope) {
  const token = request.headers.get('Cookie')?.split(';').map((cookie) => cookie.trim()).find((cookie) => cookie.startsWith(`${unlockCookieName(request, scope)}=`))?.split('=').slice(1).join('=')
  if (!token || token.length > 256) return false
  const [version, expiry, nonce, signature, extra] = token.split('.')
  const expires = Number(expiry)
  const now = Math.floor(Date.now() / 1000)
  if (extra || version !== unlockVersion[scope] || !Number.isInteger(expires) || expires <= now || expires > now + unlockLifetime || !/^[a-f0-9-]{36}$/.test(nonce ?? '') || !/^[A-Za-z0-9_-]{43}$/.test(signature ?? '')) return false
  try {
    const bytes = Uint8Array.from(atob(signature.replaceAll('-', '+').replaceAll('_', '/') + '='), (character) => character.charCodeAt(0))
    return await crypto.subtle.verify('HMAC', await unlockSigningKey(env, scope), bytes, encoder.encode(`${version}.${expiry}.${nonce}`))
  } catch {
    return false
  }
}

export function hasBookingUnlock(request: Request, env: AccessEnv) {
  return hasUnlock(request, env, 'bookings')
}

export function hasPdfUnlock(request: Request, env: AccessEnv) {
  return hasUnlock(request, env, 'pdf')
}

async function adminSigningSecret(env: AccessEnv) {
  const passwordKey = `${env.ENQUIRY_ACCESS_SECRET}:${env.ENQUIRY_ADMIN_CODE_HASH}:epoch:${(await storedOwnerCredential(env.DB, 'session_epoch')) ?? '0'}`
  return env.ENQUIRY_ADMIN_TOTP_SECRET === undefined ? passwordKey : `${passwordKey}:totp:${env.ENQUIRY_ADMIN_TOTP_SECRET}`
}

// Before migration 0037 is applied the stored value is absent, so the environment fallback applies.
export async function storedOwnerCredential(database: D1Database | undefined, key: string) {
  if (!database) return null
  try {
    const row = await database.prepare('SELECT credential_value FROM owner_credentials WHERE credential_key = ?').bind(key).first<{ credential_value: string }>()
    return row?.credential_value ?? null
  } catch (error) {
    if (error instanceof Error && error.message.includes('no such table: owner_credentials')) return null
    throw error
  }
}

export async function allowAccessAttempt(request: Request, database: D1Database, scope: string, maximumAttempts = 10) {
  const bucket = Math.floor(Date.now() / 600000)
  const clientHash = await hashText(`${bucket}:${scope}:${request.headers.get('CF-Connecting-IP') ?? 'local'}`)
  await database.prepare('DELETE FROM enquiry_access_limits WHERE bucket < ?').bind(bucket - 1).run()
  const row = await database.prepare('INSERT INTO enquiry_access_limits (bucket, client_hash, attempts) VALUES (?, ?, 1) ON CONFLICT (bucket, client_hash) DO UPDATE SET attempts = attempts + 1 RETURNING attempts').bind(bucket, clientHash).first<{ attempts: number }>()
  return Boolean(row && row.attempts <= maximumAttempts)
}