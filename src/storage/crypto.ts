/** Thin wrappers over the Web Crypto API. Nothing here talks to the network. */

export const PBKDF2_ITERATIONS = 600_000

const enc = new TextEncoder()
const dec = new TextDecoder()

export function randomBytes(n: number): Uint8Array<ArrayBuffer> {
  return crypto.getRandomValues(new Uint8Array(n))
}

/** Derives an AES-GCM key-wrapping key from a PIN, password or recovery code. */
export async function deriveKey(secret: string, salt: Uint8Array<ArrayBuffer>, iterations = PBKDF2_ITERATIONS): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', enc.encode(secret), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['wrapKey', 'unwrapKey', 'encrypt', 'decrypt'],
  )
}

/** The data key encrypts every record. It is only extractable so it can be wrapped. */
export function generateDataKey(): Promise<CryptoKey> {
  return crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt'])
}

export interface Wrapped {
  iv: Uint8Array<ArrayBuffer>
  data: ArrayBuffer
}

export async function wrapKey(key: CryptoKey, kek: CryptoKey): Promise<Wrapped> {
  const iv = randomBytes(12)
  const data = await crypto.subtle.wrapKey('raw', key, kek, { name: 'AES-GCM', iv })
  return { iv, data }
}

/** Throws if the secret was wrong (AES-GCM authentication fails). */
export function unwrapKey(w: Wrapped, kek: CryptoKey, extractable = false): Promise<CryptoKey> {
  return crypto.subtle.unwrapKey('raw', w.data, kek, { name: 'AES-GCM', iv: w.iv }, { name: 'AES-GCM', length: 256 }, extractable, [
    'encrypt',
    'decrypt',
  ])
}

export async function encryptJSON(key: CryptoKey, value: unknown): Promise<Wrapped> {
  const iv = randomBytes(12)
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(value)))
  return { iv, data }
}

export async function encryptBytes(key: CryptoKey, bytes: ArrayBuffer): Promise<Wrapped> {
  const iv = randomBytes(12)
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, bytes)
  return { iv, data }
}

export function decryptBytes(key: CryptoKey, w: Wrapped): Promise<ArrayBuffer> {
  return crypto.subtle.decrypt({ name: 'AES-GCM', iv: w.iv }, key, w.data)
}

export async function decryptJSON<T>(key: CryptoKey, w: Wrapped): Promise<T> {
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: w.iv }, key, w.data)
  return JSON.parse(dec.decode(plain)) as T
}

const B32 = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789' // no I, O, 0, 1

/** 24 characters from a 32-symbol alphabet = 120 bits, shown as six groups of four. */
export function makeRecoveryCode(): string {
  const bytes = randomBytes(24)
  const chars = [...bytes].map((b) => B32[b & 31]).join('')
  return chars.match(/.{4}/g)!.join('-')
}

export function normaliseRecoveryCode(code: string): string {
  return code
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .match(/.{1,4}/g)
    ?.join('-') ?? ''
}

export function toBase64(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf)
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s)
}

export function fromBase64(s: string): Uint8Array<ArrayBuffer> {
  const bin = atob(s)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}
