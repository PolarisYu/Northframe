import { randomBytes, scrypt, timingSafeEqual, createHash } from 'node:crypto'
const VERSION = 'v=1'
const N = 32_768
const R = 8
const P = 1
const KEY_LENGTH = 64
const MAX_SCRYPT_MEMORY = 64 * 1024 * 1024

interface PasswordHash {
  n: number
  r: number
  p: number
  salt: Buffer
  digest: Buffer
}

export async function hashPassword(password: string) {
  assertPasswordLength(password)
  const salt = randomBytes(16)
  const digest = await derive(password, salt, N, R, P)
  return `scrypt$${VERSION},N=${N},r=${R},p=${P}$${salt.toString('base64')}$${digest.toString('base64')}`
}

export async function verifyPassword(password: string, encoded: string) {
  if (typeof password !== 'string' || password.length === 0 || password.length > 256) return false
  const { n, r, p, salt, digest } = parsePasswordHash(encoded)
  const candidate = await derive(password, salt, n, r, p)
  return timingSafeEqual(candidate, digest)
}

export function parsePasswordHash(encoded: string): PasswordHash {
  const parts = encoded.split('$')
  if (parts.length !== 4 || parts[0] !== 'scrypt') throw new Error('Invalid password hash format')
  const parameters = new Map<string, string>()
  for (const part of (parts[1] ?? '').split(',')) {
    const [key, value] = part.split('=')
    if (key && value) parameters.set(key, value)
  }
  if (parameters.get('v') !== '1') throw new Error('Unsupported password hash version')

  const n = numericParameter(parameters, 'N', N, N)
  const r = numericParameter(parameters, 'r', 8, 8)
  const p = numericParameter(parameters, 'p', 1, 1)
  if ((n & (n - 1)) !== 0) throw new Error('Invalid scrypt work factor')

  const salt = decodeBase64(parts[2], 16, 64)
  const digest = decodeBase64(parts[3], KEY_LENGTH, KEY_LENGTH)
  return { n, r, p, salt, digest }
}

export function tokenDigest(token: string) {
  return createHash('sha256').update(token, 'utf8').digest('hex')
}

// Article passwords use the schema shape `scrypt$<base64 salt>$<hex key>` with
// the same fixed scrypt work factors as the administrator hash.
export const ARTICLE_PASSWORD_MIN_LENGTH = 12
export const ARTICLE_PASSWORD_MAX_LENGTH = 256

export async function hashArticlePassword(password: string) {
  if (typeof password !== 'string' || password.length < ARTICLE_PASSWORD_MIN_LENGTH || password.length > ARTICLE_PASSWORD_MAX_LENGTH) {
    throw new Error(`Article password must contain ${ARTICLE_PASSWORD_MIN_LENGTH}-${ARTICLE_PASSWORD_MAX_LENGTH} characters`)
  }
  const salt = randomBytes(16)
  const digest = await derive(password, salt, N, R, P)
  return `scrypt$${salt.toString('base64')}$${digest.toString('hex')}`
}

export async function verifyArticlePassword(password: string, encoded: string) {
  if (typeof password !== 'string' || password.length === 0 || password.length > 256) return false
  const parts = encoded.split('$')
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false
  try {
    const salt = decodeBase64(parts[1], 16, 64)
    const expected = parts[2] ?? ''
    if (!/^[a-f0-9]{128}$/.test(expected)) return false
    const digest = await derive(password, salt, N, R, P)
    return timingSafeEqual(digest, Buffer.from(expected, 'hex'))
  } catch {
    return false
  }
}

export function randomToken() {
  return randomBytes(32).toString('base64url')
}

export function digestsEqual(left: string, right: string) {
  if (!/^[a-f0-9]{64}$/.test(left) || !/^[a-f0-9]{64}$/.test(right)) return false
  return timingSafeEqual(Buffer.from(left, 'hex'), Buffer.from(right, 'hex'))
}

function assertPasswordLength(password: string) {
  if (typeof password !== 'string' || password.length < 16 || password.length > 256) {
    throw new Error('Password must contain 16-256 characters')
  }
}

function numericParameter(parameters: Map<string, string | undefined>, name: string, minimum: number, maximum: number) {
  const raw = parameters.get(name)
  const value = Number(raw)
  if (!Number.isSafeInteger(value) || value < minimum || value > maximum) {
    throw new Error(`Invalid scrypt ${name} parameter`)
  }
  return value
}

function decodeBase64(value: string | undefined, minimumBytes: number, maximumBytes: number) {
  if (!value || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) throw new Error('Invalid password hash encoding')
  const decoded = Buffer.from(value, 'base64')
  if (decoded.length < minimumBytes || decoded.length > maximumBytes || decoded.toString('base64') !== value) {
    throw new Error('Invalid password hash encoding')
  }
  return decoded
}

async function derive(password: string, salt: Buffer, n: number, r: number, p: number) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, KEY_LENGTH, { N: n, r, p, maxmem: MAX_SCRYPT_MEMORY }, (error, derived) => {
      if (error) reject(error)
      else resolve(derived)
    })
  })
}
