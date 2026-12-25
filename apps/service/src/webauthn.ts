import { createPublicKey, createHash, timingSafeEqual, verify as cryptoVerify, type KeyObject } from 'node:crypto'

export class WebAuthnError extends Error {
  constructor(message: string, readonly statusCode = 400) {
    super(message)
    this.name = 'WebAuthnError'
  }
}

export interface WebAuthnRegistrationResponse {
  id: string
  rawId: string
  type: string
  authenticatorAttachment?: string
  response: {
    clientDataJSON: string
    attestationObject: string
    transports?: string[]
  }
}

export interface WebAuthnAssertionResponse {
  id: string
  rawId: string
  type: string
  authenticatorAttachment?: string
  response: {
    clientDataJSON: string
    authenticatorData: string
    signature: string
    userHandle?: string | null
  }
}

export interface VerifiedRegistration {
  credentialId: string
  publicKey: string
  algorithm: number
  signCount: number
  transports: string
}

export interface VerifiedAssertion {
  credentialId: string
  signCount: number
  flags: number
}

const FLAG_UP = 0x01
const FLAG_UV = 0x04
const FLAG_AT = 0x40
const FLAG_ED = 0x80

const SUPPORTED_ALGORITHMS = new Set([-7, -257, -8])

export function toBase64Url(bytes: Uint8Array) {
  return Buffer.from(bytes).toString('base64url')
}

export function fromBase64Url(value: string) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]*$/.test(value)) {
    throw new WebAuthnError('凭据数据格式无效。')
  }
  return Buffer.from(value, 'base64url')
}

type CborValue = number | bigint | Uint8Array | string | boolean | null | CborValue[] | Map<CborValue, CborValue>

function decodeCbor(input: Uint8Array, start = 0): { value: CborValue; offset: number } {
  let offset = start
  const readLength = (additional: number): number => {
    if (additional < 24) return additional
    if (additional === 24) {
      const length = input[offset]!
      offset += 1
      return length
    }
    if (additional === 25) {
      const length = input[offset]! * 256 + input[offset + 1]!
      offset += 2
      return length
    }
    if (additional === 26) {
      const length = ((input[offset]! << 24) >>> 0) + (input[offset + 1]! << 16) + (input[offset + 2]! << 8) + input[offset + 3]!
      offset += 4
      return length
    }
    if (additional === 27) {
      let length = 0n
      for (let index = 0; index < 8; index += 1) length = (length << 8n) | BigInt(input[offset + index]!)
      offset += 8
      if (length > BigInt(Number.MAX_SAFE_INTEGER)) throw new WebAuthnError('凭据数据过大。')
      return Number(length)
    }
    throw new WebAuthnError('凭据 CBOR 编码无效。')
  }
  if (offset >= input.length) throw new WebAuthnError('凭据 CBOR 数据不完整。')
  const initial = input[offset]!
  offset += 1
  const major = initial >> 5
  const additional = initial & 0x1f
  if (major === 0) return { value: readLength(additional), offset }
  if (major === 1) return { value: -1 - readLength(additional), offset }
  if (major === 2) {
    const length = readLength(additional)
    if (offset + length > input.length) throw new WebAuthnError('凭据 CBOR 字节串不完整。')
    const value = input.slice(offset, offset + length)
    return { value, offset: offset + length }
  }
  if (major === 3) {
    const length = readLength(additional)
    if (offset + length > input.length) throw new WebAuthnError('凭据 CBOR 文本不完整。')
    const value = new TextDecoder().decode(input.slice(offset, offset + length))
    return { value, offset: offset + length }
  }
  if (major === 4) {
    const length = readLength(additional)
    const value: CborValue[] = []
    for (let index = 0; index < length; index += 1) {
      const item = decodeCbor(input, offset)
      value.push(item.value)
      offset = item.offset
    }
    return { value, offset }
  }
  if (major === 5) {
    const length = readLength(additional)
    const value = new Map<CborValue, CborValue>()
    for (let index = 0; index < length; index += 1) {
      const key = decodeCbor(input, offset)
      offset = key.offset
      const item = decodeCbor(input, offset)
      offset = item.offset
      value.set(key.value, item.value)
    }
    return { value, offset }
  }
  if (major === 6) {
    readLength(additional)
    return decodeCbor(input, offset)
  }
  if (major === 7) {
    if (additional === 20) return { value: false, offset }
    if (additional === 21) return { value: true, offset }
    if (additional === 22 || additional === 23) return { value: null, offset }
    if (additional === 25) {
      const half = (input[offset]! << 8) | input[offset + 1]!
      offset += 2
      const sign = half & 0x8000 ? -1 : 1
      const exponent = (half >> 10) & 0x1f
      const fraction = half & 0x3ff
      const value = exponent === 0
        ? sign * fraction * 2 ** -24
        : sign * (1 + fraction / 1024) * 2 ** (exponent - 15)
      return { value, offset }
    }
    if (additional === 26) {
      const value = input.slice(offset, offset + 4).reduce((acc, byte) => acc * 256 + byte, 0)
      offset += 4
      return { value, offset }
    }
    if (additional === 27) {
      const buffer = Buffer.from(input.slice(offset, offset + 8))
      offset += 8
      return { value: buffer.readDoubleBE(0), offset }
    }
    if (additional === 24) {
      offset += 1
      return { value: null, offset }
    }
    return { value: null, offset }
  }
  throw new WebAuthnError('不支持的 CBOR 数据。')
}

function decodeClientData(clientDataJSON: string, expectedType: string, expectedChallenge: string, expectedOrigin: string) {
  let clientData: Record<string, unknown>
  try {
    const decoded = JSON.parse(fromBase64Url(clientDataJSON).toString('utf8')) as unknown
    if (typeof decoded !== 'object' || decoded === null) throw new Error('not an object')
    clientData = decoded as Record<string, unknown>
  } catch {
    throw new WebAuthnError('浏览器返回的凭据校验数据无效。')
  }
  if (clientData.type !== expectedType) throw new WebAuthnError('凭据操作类型不匹配。')
  if (typeof clientData.challenge !== 'string' || clientData.challenge !== expectedChallenge) {
    throw new WebAuthnError('凭据挑战不匹配，请重试。')
  }
  if (typeof clientData.origin !== 'string' || clientData.origin !== expectedOrigin) {
    throw new WebAuthnError('凭据来源不匹配。')
  }
  return clientData
}

function parseAuthenticatorData(data: Buffer, expectedRpId: string) {
  if (data.length < 37) throw new WebAuthnError('凭据认证数据不完整。')
  const expectedHash = createHash('sha256').update(expectedRpId).digest()
  const actualHash = data.subarray(0, 32)
  if (actualHash.length !== expectedHash.length || !timingSafeEqual(actualHash, expectedHash)) {
    throw new WebAuthnError('凭据 RP ID 不匹配。')
  }
  const flags = data[32]!
  const signCount = data.readUInt32BE(33)
  return { flags, signCount }
}

function coseToKey(coseBytes: Buffer): { key: KeyObject; algorithm: number } {
  const decoded = decodeCbor(coseBytes)
  if (!(decoded.value instanceof Map)) throw new WebAuthnError('凭据公钥格式无效。')
  const map = decoded.value
  const kty = map.get(1)
  const algorithm = map.get(3)
  if (typeof kty !== 'number' || typeof algorithm !== 'number' || !SUPPORTED_ALGORITHMS.has(algorithm)) {
    throw new WebAuthnError('不支持的凭据算法。')
  }
  try {
    if (kty === 2 && algorithm === -7) {
      const crv = map.get(-1)
      const x = map.get(-2)
      const y = map.get(-3)
      if (crv !== 1 || !(x instanceof Uint8Array) || !(y instanceof Uint8Array)) throw new Error('EC2')
      return {
        algorithm,
        key: createPublicKey({
          key: {
            kty: 'EC',
            crv: 'P-256',
            x: toBase64Url(x),
            y: toBase64Url(y),
          },
          format: 'jwk',
        }),
      }
    }
    if (kty === 3 && algorithm === -257) {
      const n = map.get(-1)
      const e = map.get(-2)
      if (!(n instanceof Uint8Array) || !(e instanceof Uint8Array)) throw new Error('RSA')
      return {
        algorithm,
        key: createPublicKey({
          key: {
            kty: 'RSA',
            n: toBase64Url(n),
            e: toBase64Url(e),
          },
          format: 'jwk',
        }),
      }
    }
    if (kty === 1 && algorithm === -8) {
      const crv = map.get(-1)
      const x = map.get(-2)
      if (crv !== 6 || !(x instanceof Uint8Array)) throw new Error('OKP')
      return {
        algorithm,
        key: createPublicKey({
          key: {
            kty: 'OKP',
            crv: 'Ed25519',
            x: toBase64Url(x),
          },
          format: 'jwk',
        }),
      }
    }
  } catch {
    throw new WebAuthnError('凭据公钥无效。')
  }
  throw new WebAuthnError('不支持的凭据公钥类型。')
}

function verifySignature(algorithm: number, key: KeyObject, data: Buffer, signature: Buffer) {
  try {
    if (algorithm === -7) {
      return cryptoVerify('sha256', data, { key, dsaEncoding: 'der' }, signature)
    }
    if (algorithm === -257) {
      return cryptoVerify('sha256', data, key, signature)
    }
    if (algorithm === -8) {
      return cryptoVerify(null, data, key, signature)
    }
  } catch {
    return false
  }
  return false
}

export function verifyRegistration(
  response: WebAuthnRegistrationResponse,
  expected: { challenge: string; origin: string; rpId: string },
): VerifiedRegistration {
  if (!response || response.type !== 'public-key' || typeof response.response?.clientDataJSON !== 'string'
    || typeof response.response?.attestationObject !== 'string') {
    throw new WebAuthnError('通行密钥注册数据无效。')
  }
  decodeClientData(response.response.clientDataJSON, 'webauthn.create', expected.challenge, expected.origin)
  let attestationObject: Buffer
  try {
    attestationObject = fromBase64Url(response.response.attestationObject)
  } catch {
    throw new WebAuthnError('通行密钥注册数据无效。')
  }
  const decoded = decodeCbor(attestationObject)
  if (!(decoded.value instanceof Map)) throw new WebAuthnError('通行密钥注册数据无效。')
  const authDataValue = decoded.value.get('authData')
  if (!(authDataValue instanceof Uint8Array)) throw new WebAuthnError('通行密钥注册数据无效。')
  const authData = Buffer.from(authDataValue)
  const { flags, signCount } = parseAuthenticatorData(authData, expected.rpId)
  if ((flags & FLAG_UP) === 0 || (flags & FLAG_UV) === 0 || (flags & FLAG_AT) === 0) {
    throw new WebAuthnError('通行密钥未完成用户验证。')
  }
  let offset = 37
  if (authData.length < offset + 18) throw new WebAuthnError('通行密钥注册数据不完整。')
  offset += 16
  const credentialIdLength = authData.readUInt16BE(offset)
  offset += 2
  if (credentialIdLength < 16 || credentialIdLength > 1024 || authData.length < offset + credentialIdLength) {
    throw new WebAuthnError('通行密钥标识无效。')
  }
  const credentialIdBytes = authData.subarray(offset, offset + credentialIdLength)
  offset += credentialIdLength
  const publicKeyDecoded = decodeCbor(authData, offset)
  const end = publicKeyDecoded.offset
  if ((flags & FLAG_ED) !== 0 && end >= authData.length) throw new WebAuthnError('通行密钥扩展数据无效。')
  const coseBytes = authData.subarray(offset, end)
  const { algorithm } = coseToKey(Buffer.from(coseBytes))
  const credentialId = toBase64Url(credentialIdBytes)
  if (typeof response.id === 'string' && response.id.length > 0 && response.id !== credentialId) {
    throw new WebAuthnError('通行密钥标识不匹配。')
  }
  const transports = Array.isArray(response.response.transports)
    ? response.response.transports.filter((value): value is string => typeof value === 'string' && value.length <= 32).slice(0, 8).join(',')
    : ''
  return {
    credentialId,
    publicKey: toBase64Url(coseBytes),
    algorithm,
    signCount,
    transports,
  }
}

export function verifyAssertion(
  response: WebAuthnAssertionResponse,
  expected: { challenge: string; origin: string; rpId: string; publicKey: string; algorithm: number },
): VerifiedAssertion {
  if (!response || response.type !== 'public-key' || typeof response.response?.clientDataJSON !== 'string'
    || typeof response.response?.authenticatorData !== 'string' || typeof response.response?.signature !== 'string') {
    throw new WebAuthnError('通行密钥登录数据无效。')
  }
  decodeClientData(response.response.clientDataJSON, 'webauthn.get', expected.challenge, expected.origin)
  const authData = fromBase64Url(response.response.authenticatorData)
  const { flags, signCount } = parseAuthenticatorData(authData, expected.rpId)
  if ((flags & FLAG_UP) === 0 || (flags & FLAG_UV) === 0) {
    throw new WebAuthnError('通行密钥未完成用户验证。')
  }
  const clientDataBytes = fromBase64Url(response.response.clientDataJSON)
  const clientDataHash = createHash('sha256').update(clientDataBytes).digest()
  const signedData = Buffer.concat([authData, clientDataHash])
  const signature = fromBase64Url(response.response.signature)
  const coseBytes = fromBase64Url(expected.publicKey)
  const { key, algorithm } = coseToKey(coseBytes)
  if (algorithm !== expected.algorithm) throw new WebAuthnError('通行密钥算法不匹配。')
  if (!verifySignature(algorithm, key, signedData, signature)) {
    throw new WebAuthnError('通行密钥签名验证失败。')
  }
  const credentialId = toBase64Url(fromBase64Url(response.rawId || response.id))
  if (response.id !== credentialId || (response.rawId && response.rawId !== credentialId)) {
    throw new WebAuthnError('通行密钥标识不匹配。')
  }
  return { credentialId, signCount, flags }
}
