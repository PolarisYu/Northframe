import type {
  PasskeyCreationOptions,
  PasskeyRequestOptions,
  WebAuthnAssertionPayload,
  WebAuthnRegistrationPayload,
} from './auth'

function decodeBase64Url(value: string): ArrayBuffer {
  if (!/^[A-Za-z0-9_-]*$/.test(value)) throw new Error('通行密钥数据格式无效。')
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/')
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4)
  const binary = atob(padded)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
  return bytes.buffer
}

function encodeBase64Url(value: ArrayBuffer): string {
  const bytes = new Uint8Array(value)
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function descriptor(entry: { type: 'public-key'; id: string; transports?: string[] }): PublicKeyCredentialDescriptor {
  const value: PublicKeyCredentialDescriptor = {
    type: 'public-key',
    id: decodeBase64Url(entry.id),
  }
  if (entry.transports && entry.transports.length > 0) {
    value.transports = entry.transports as AuthenticatorTransport[]
  }
  return value
}

function passkeyError(reason: unknown): Error {
  if (reason instanceof DOMException) {
    if (reason.name === 'NotAllowedError' || reason.name === 'AbortError') {
      return new Error('通行密钥操作已取消或超时。')
    }
    if (reason.name === 'InvalidStateError') {
      return new Error('该通行密钥已经在此设备上注册。')
    }
    if (reason.name === 'SecurityError') {
      return new Error('当前页面不满足 HTTPS 或来源要求，浏览器拒绝了通行密钥操作。')
    }
  }
  return reason instanceof Error ? reason : new Error('通行密钥操作失败。')
}

export function isPasskeySupported(): boolean {
  return typeof window !== 'undefined'
    && window.isSecureContext
    && typeof window.PublicKeyCredential === 'function'
    && typeof navigator !== 'undefined'
    && typeof navigator.credentials?.create === 'function'
    && typeof navigator.credentials?.get === 'function'
}

export async function createPasskeyCredential(options: PasskeyCreationOptions): Promise<WebAuthnRegistrationPayload> {
  if (!isPasskeySupported()) {
    throw new Error('当前浏览器不支持通行密钥（需要 HTTPS、安全上下文与 WebAuthn 支持）。')
  }
  const publicKey: PublicKeyCredentialCreationOptions = {
    challenge: decodeBase64Url(options.challenge),
    rp: options.rp,
    user: {
      id: decodeBase64Url(options.user.id),
      name: options.user.name,
      displayName: options.user.displayName,
    },
    pubKeyCredParams: options.pubKeyCredParams as PublicKeyCredentialParameters[],
    timeout: options.timeout,
    attestation: options.attestation,
    authenticatorSelection: {
      residentKey: options.authenticatorSelection.residentKey as ResidentKeyRequirement,
      userVerification: options.authenticatorSelection.userVerification as UserVerificationRequirement,
    },
    excludeCredentials: options.excludeCredentials.map(descriptor),
  }
  let credential: Credential | null
  try {
    credential = await navigator.credentials.create({ publicKey })
  } catch (reason) {
    throw passkeyError(reason)
  }
  if (!credential || credential.type !== 'public-key') throw new Error('已取消通行密钥注册。')
  const pk = credential as PublicKeyCredential
  const response = pk.response as AuthenticatorAttestationResponse
  const transports = typeof response.getTransports === 'function' ? response.getTransports() : []
  const payload: WebAuthnRegistrationPayload = {
    id: pk.id,
    rawId: encodeBase64Url(pk.rawId),
    type: pk.type,
    response: {
      clientDataJSON: encodeBase64Url(response.clientDataJSON),
      attestationObject: encodeBase64Url(response.attestationObject),
      transports,
    },
  }
  if (pk.authenticatorAttachment) payload.authenticatorAttachment = pk.authenticatorAttachment
  return payload
}

export async function getPasskeyAssertion(options: PasskeyRequestOptions): Promise<WebAuthnAssertionPayload> {
  if (!isPasskeySupported()) {
    throw new Error('当前浏览器不支持通行密钥（需要 HTTPS、安全上下文与 WebAuthn 支持）。')
  }
  const publicKey: PublicKeyCredentialRequestOptions = {
    challenge: decodeBase64Url(options.challenge),
    rpId: options.rpId,
    timeout: options.timeout,
    userVerification: options.userVerification as UserVerificationRequirement,
    allowCredentials: options.allowCredentials.map(descriptor),
  }
  let credential: Credential | null
  try {
    credential = await navigator.credentials.get({ publicKey })
  } catch (reason) {
    throw passkeyError(reason)
  }
  if (!credential || credential.type !== 'public-key') throw new Error('已取消通行密钥登录。')
  const pk = credential as PublicKeyCredential
  const response = pk.response as AuthenticatorAssertionResponse
  const payload: WebAuthnAssertionPayload = {
    id: pk.id,
    rawId: encodeBase64Url(pk.rawId),
    type: pk.type,
    response: {
      clientDataJSON: encodeBase64Url(response.clientDataJSON),
      authenticatorData: encodeBase64Url(response.authenticatorData),
      signature: encodeBase64Url(response.signature),
      userHandle: response.userHandle ? encodeBase64Url(response.userHandle) : null,
    },
  }
  if (pk.authenticatorAttachment) payload.authenticatorAttachment = pk.authenticatorAttachment
  return payload
}
