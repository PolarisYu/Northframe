import { createHmac, randomInt, timingSafeEqual } from 'node:crypto'
import { tokenDigest } from './password'

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
const TOTP_PERIOD_SECONDS = 30
const TOTP_DIGITS = 6
const RECOVERY_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
const RECOVERY_LENGTH = 10

export function base32Encode(bytes: Uint8Array) {
  let bits = 0
  let value = 0
  let output = ''
  for (const byte of bytes) {
    value = (value << 8) | byte
    bits += 8
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31] ?? ''
      bits -= 5
    }
  }
  if (bits > 0) output += BASE32_ALPHABET[(value << (5 - bits)) & 31] ?? ''
  return output
}

export function base32Decode(input: string) {
  const clean = input.toUpperCase().replace(/[\s=-]/g, '')
  if (!/^[A-Z2-7]+$/.test(clean)) throw new Error('Invalid base32 value')
  let bits = 0
  let value = 0
  const output: number[] = []
  for (const char of clean) {
    const index = BASE32_ALPHABET.indexOf(char)
    if (index < 0) throw new Error('Invalid base32 value')
    value = (value << 5) | index
    bits += 5
    if (bits >= 8) {
      output.push((value >>> (bits - 8)) & 0xff)
      bits -= 8
    }
  }
  return Buffer.from(output)
}

export function generateTotpSecret(bytes = 20) {
  const buffer = new Uint8Array(bytes)
  for (let index = 0; index < buffer.length; index += 1) buffer[index] = randomInt(0, 256)
  return base32Encode(buffer)
}

export function totpCode(secret: string, step: number) {
  const key = base32Decode(secret)
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(step))
  const digest = createHmac('sha1', key).update(counter).digest()
  const offset = digest[digest.length - 1]! & 0x0f
  const binary = ((digest[offset]! & 0x7f) << 24)
    | ((digest[offset + 1]! & 0xff) << 16)
    | ((digest[offset + 2]! & 0xff) << 8)
    | (digest[offset + 3]! & 0xff)
  return String(binary % 10 ** TOTP_DIGITS).padStart(TOTP_DIGITS, '0')
}

export function currentTotpStep(nowMs: number) {
  return Math.floor(nowMs / (TOTP_PERIOD_SECONDS * 1000))
}

/**
 * Verify a 6-digit TOTP code within ±window steps. Returns the matched step so
 * callers can reject a replay of the same code before the next time window.
 */
export function verifyTotp(secret: string, code: string, nowMs: number, window = 1) {
  const candidate = code.replace(/\s/g, '')
  if (!/^\d{6}$/.test(candidate)) return null
  const current = currentTotpStep(nowMs)
  let matched: number | null = null
  for (let offset = -window; offset <= window; offset += 1) {
    const step = current + offset
    if (step < 0) continue
    let expected: string
    try {
      expected = totpCode(secret, step)
    } catch {
      return null
    }
    if (timingSafeEqual(Buffer.from(candidate), Buffer.from(expected))) matched = step
  }
  return matched
}

export function otpauthUri(options: { issuer: string; account: string; secret: string }) {
  const label = `${encodeURIComponent(options.issuer)}:${encodeURIComponent(options.account)}`
  const query = new URLSearchParams({
    secret: options.secret,
    issuer: options.issuer,
    algorithm: 'SHA1',
    digits: String(TOTP_DIGITS),
    period: String(TOTP_PERIOD_SECONDS),
  })
  return `otpauth://totp/${label}?${query.toString()}`
}

export function generateRecoveryCodes(count = 8) {
  const codes: string[] = []
  for (let index = 0; index < count; index += 1) {
    let raw = ''
    for (let char = 0; char < RECOVERY_LENGTH; char += 1) {
      raw += RECOVERY_ALPHABET[randomInt(0, RECOVERY_ALPHABET.length)] ?? ''
    }
    codes.push(`${raw.slice(0, 5)}-${raw.slice(5)}`)
  }
  return codes
}

export function normalizeRecoveryCode(input: string) {
  return input.toUpperCase().replace(/[^A-Z2-7]/g, '')
}

export function hashRecoveryCode(input: string) {
  return tokenDigest(`northframe-recovery:${normalizeRecoveryCode(input)}`)
}
