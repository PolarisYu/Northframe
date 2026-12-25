import assert from 'node:assert/strict'
import { createHash, generateKeyPairSync, randomBytes, sign as cryptoSign } from 'node:crypto'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { mkdtemp, rm } from 'node:fs/promises'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import type { FastifyInstance, LightMyRequestResponse } from 'fastify'
import { buildApp } from '../src/app'
import { loadConfig } from '../src/config'
import { hashPassword } from '../src/password'
import { currentTotpStep, totpCode } from '../src/totp'

const ADMIN_PASSWORD = 'test-password-12345'
const ADMIN_HASH = await hashPassword(ADMIN_PASSWORD)
const PUBLIC_ORIGIN = 'http://localhost:3000'
const ADMIN_ORIGIN = 'http://127.0.0.1:5173'
const ADMIN_HOST = '127.0.0.1:5173'

interface Auth {
  cookie: string
  csrfToken: string
}

function originHeaders(extra: Record<string, string> = {}) {
  return { origin: ADMIN_ORIGIN, host: ADMIN_HOST, ...extra }
}

async function makeService(
  t: test.TestContext,
  options: { now?: () => number; env?: Record<string, string> } = {},
) {
  const storageRoot = await mkdtemp(path.join(tmpdir(), 'northframe-security-auth-'))
  const app = await buildApp({
    NODE_ENV: 'test',
    NORTHFRAME_STORAGE_ROOT: storageRoot,
    NORTHFRAME_PUBLIC_ORIGIN: PUBLIC_ORIGIN,
    NORTHFRAME_ADMIN_ORIGIN: ADMIN_ORIGIN,
    NORTHFRAME_ADMIN_USERNAME: 'admin',
    NORTHFRAME_ADMIN_PASSWORD_HASH: ADMIN_HASH,
    ...(options.env ?? {}),
  }, options.now ? { now: options.now } : {})
  t.after(async () => {
    await app.close()
    await rm(storageRoot, { recursive: true, force: true })
  })
  return { app, storageRoot }
}

function setCookiePairs(response: LightMyRequestResponse) {
  const raw = response.headers['set-cookie']
  const values = Array.isArray(raw) ? raw : raw ? [raw] : []
  return values
    .map((value) => value.split(';', 1)[0] ?? '')
    .filter((pair) => pair.includes('=') && !pair.endsWith('='))
}

function headerCookie(response: LightMyRequestResponse) {
  return setCookiePairs(response).join('; ')
}

async function passwordLogin(app: FastifyInstance, remoteAddress = '198.51.100.10'): Promise<Auth> {
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    remoteAddress,
    headers: originHeaders(),
    payload: { username: 'admin', password: ADMIN_PASSWORD },
  })
  assert.equal(response.statusCode, 200, response.body)
  const body = response.json()
  assert.ok(body.user?.username, 'expected a completed login session')
  return { cookie: headerCookie(response), csrfToken: body.csrfToken as string }
}

async function startMfa(app: FastifyInstance, remoteAddress = '198.51.100.11') {
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    remoteAddress,
    headers: originHeaders(),
    payload: { username: 'admin', password: ADMIN_PASSWORD },
  })
  assert.equal(response.statusCode, 200, response.body)
  const body = response.json()
  assert.equal(body.mfaRequired, true)
  assert.equal(response.headers['set-cookie'], undefined)
  return { challengeToken: body.challengeToken as string, methods: body.methods as string[] }
}

async function enrollTotp(app: FastifyInstance, auth: Auth, now: () => number) {
  const setup = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/account/mfa/totp/setup',
    headers: originHeaders({ cookie: auth.cookie, 'x-csrf-token': auth.csrfToken }),
    payload: {},
  })
  assert.equal(setup.statusCode, 200, setup.body)
  const secret = setup.json().secret as string
  const enable = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/account/mfa/totp/enable',
    headers: originHeaders({ cookie: auth.cookie, 'x-csrf-token': auth.csrfToken }),
    payload: { code: totpCode(secret, currentTotpStep(now())) },
  })
  assert.equal(enable.statusCode, 200, enable.body)
  return { secret, recoveryCodes: enable.json().recoveryCodes as string[] }
}

function cborHeader(major: number, length: number) {
  if (length < 24) return Buffer.from([(major << 5) | length])
  if (length < 256) return Buffer.from([(major << 5) | 24, length])
  if (length < 65_536) {
    const buffer = Buffer.alloc(3)
    buffer[0] = (major << 5) | 25
    buffer.writeUInt16BE(length, 1)
    return buffer
  }
  const buffer = Buffer.alloc(5)
  buffer[0] = (major << 5) | 26
  buffer.writeUInt32BE(length, 1)
  return buffer
}

function encodeCbor(value: unknown): Buffer {
  if (typeof value === 'number') {
    if (value >= 0) return Buffer.concat([cborHeader(0, value), Buffer.alloc(0)])
    return Buffer.concat([cborHeader(1, -1 - value), Buffer.alloc(0)])
  }
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) {
    const bytes = Buffer.from(value)
    return Buffer.concat([cborHeader(2, bytes.length), bytes])
  }
  if (typeof value === 'string') {
    const bytes = Buffer.from(value, 'utf8')
    return Buffer.concat([cborHeader(3, bytes.length), bytes])
  }
  if (Array.isArray(value)) {
    return Buffer.concat([cborHeader(4, value.length), ...value.map(encodeCbor)])
  }
  if (value instanceof Map) {
    const parts: Buffer[] = [cborHeader(5, value.size)]
    for (const [key, entry] of value) parts.push(encodeCbor(key), encodeCbor(entry))
    return Buffer.concat(parts)
  }
  if (value === null || value === undefined) return Buffer.from([0xf6])
  if (typeof value === 'boolean') return Buffer.from([value ? 0xf5 : 0xf4])
  throw new Error('unsupported CBOR test value')
}

function softwarePasskey(rpId: string, origin: string) {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' })
  const jwk = publicKey.export({ format: 'jwk' }) as { x: string; y: string }
  const cose = encodeCbor(new Map<number, unknown>([
    [1, 2],
    [3, -7],
    [-1, 1],
    [-2, Buffer.from(jwk.x, 'base64url')],
    [-3, Buffer.from(jwk.y, 'base64url')],
  ]))
  const credentialId = randomBytes(32)
  const credentialIdB64 = credentialId.toString('base64url')
  const rpHash = createHash('sha256').update(rpId).digest()
  let counter = 0

  function registrationResponse(challenge: string, userVerified = true) {
    const clientDataJSON = Buffer.from(JSON.stringify({
      type: 'webauthn.create',
      challenge,
      origin,
      crossOrigin: false,
    }))
    const counterBytes = Buffer.alloc(4)
    counterBytes.writeUInt32BE(0)
    const lengthBytes = Buffer.alloc(2)
    lengthBytes.writeUInt16BE(credentialId.length)
    const authData = Buffer.concat([
      rpHash,
      Buffer.from([userVerified ? 0x45 : 0x41]),
      counterBytes,
      Buffer.alloc(16),
      lengthBytes,
      credentialId,
      cose,
    ])
    const attestationObject = encodeCbor(new Map<unknown, unknown>([
      ['fmt', 'none'],
      ['attStmt', new Map()],
      ['authData', authData],
    ]))
    return {
      id: credentialIdB64,
      rawId: credentialIdB64,
      type: 'public-key',
      response: {
        clientDataJSON: clientDataJSON.toString('base64url'),
        attestationObject: attestationObject.toString('base64url'),
        transports: ['internal'],
      },
    }
  }

  function assertionResponse(challenge: string, nextCounter?: number, userVerified = true) {
    counter = nextCounter ?? counter + 1
    const clientDataJSON = Buffer.from(JSON.stringify({
      type: 'webauthn.get',
      challenge,
      origin,
      crossOrigin: false,
    }))
    const counterBytes = Buffer.alloc(4)
    counterBytes.writeUInt32BE(counter)
    const authData = Buffer.concat([rpHash, Buffer.from([userVerified ? 0x05 : 0x01]), counterBytes])
    const clientHash = createHash('sha256').update(clientDataJSON).digest()
    const signature = cryptoSign('sha256', Buffer.concat([authData, clientHash]), {
      key: privateKey,
      dsaEncoding: 'der',
    })
    return {
      id: credentialIdB64,
      rawId: credentialIdB64,
      type: 'public-key',
      response: {
        clientDataJSON: clientDataJSON.toString('base64url'),
        authenticatorData: authData.toString('base64url'),
        signature: signature.toString('base64url'),
        userHandle: null,
      },
    }
  }

  return { credentialIdB64, registrationResponse, assertionResponse }
}

async function authenticateWith(app: FastifyInstance, auth: Auth, remoteAddress = '198.51.100.10') {
  return app.inject({
    method: 'GET',
    url: '/api/v1/auth/session',
    remoteAddress,
    headers: originHeaders({ cookie: auth.cookie }),
  })
}

test('TOTP enrollment, login challenge, replay protection, recovery codes and disable flow work end to end', async (t) => {
  let now = Date.UTC(2026, 0, 1, 12, 0, 0)
  const { app } = await makeService(t, { now: () => now })
  const auth = await passwordLogin(app)

  const accountBefore = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/account',
    headers: originHeaders({ cookie: auth.cookie }),
  })
  assert.equal(accountBefore.json().security.totpEnabled, false)
  assert.equal(accountBefore.json().security.passkeyCount, 0)

  const noCsrfSetup = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/account/mfa/totp/setup',
    headers: originHeaders({ cookie: auth.cookie }),
    payload: {},
  })
  assert.equal(noCsrfSetup.statusCode, 403)

  const setup = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/account/mfa/totp/setup',
    headers: originHeaders({ cookie: auth.cookie, 'x-csrf-token': auth.csrfToken }),
    payload: {},
  })
  assert.equal(setup.statusCode, 200, setup.body)
  const setupBody = setup.json()
  assert.match(setupBody.secret, /^[A-Z2-7]{32}$/)
  assert.match(setupBody.otpauthUri, /^otpauth:\/\/totp\/Northframe:admin\?/)
  assert.equal(setupBody.secret, new URL(setupBody.otpauthUri).searchParams.get('secret'))

  const badEnable = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/account/mfa/totp/enable',
    headers: originHeaders({ cookie: auth.cookie, 'x-csrf-token': auth.csrfToken }),
    payload: { code: '000000' },
  })
  assert.equal(badEnable.statusCode, 400)

  const secret = setupBody.secret as string
  const enable = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/account/mfa/totp/enable',
    headers: originHeaders({ cookie: auth.cookie, 'x-csrf-token': auth.csrfToken }),
    payload: { code: totpCode(secret, currentTotpStep(now)) },
  })
  assert.equal(enable.statusCode, 200, enable.body)
  const recoveryCodes = enable.json().recoveryCodes as string[]
  assert.equal(recoveryCodes.length, 8)
  assert.equal(new Set(recoveryCodes).size, 8)

  const accountEnabled = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/account',
    headers: originHeaders({ cookie: auth.cookie }),
  })
  assert.equal(accountEnabled.json().security.totpEnabled, true)
  assert.equal(accountEnabled.json().security.recoveryCodesRemaining, 8)

  // Password login now yields a short-lived MFA challenge instead of cookies.
  const ip = '198.51.100.21'
  const challenge = await startMfa(app, ip)
  assert.deepEqual(challenge.methods, ['totp', 'recovery'])
  const wrongCode = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/mfa/verify',
    remoteAddress: ip,
    headers: originHeaders(),
    payload: { challengeToken: challenge.challengeToken, method: 'totp', code: '000000' },
  })
  assert.equal(wrongCode.statusCode, 401)

  // The enrollment code was used for the current step; advance one window.
  now += 30_000
  const code = totpCode(secret, currentTotpStep(now))
  const verified = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/mfa/verify',
    remoteAddress: ip,
    headers: originHeaders(),
    payload: { challengeToken: challenge.challengeToken, method: 'totp', code },
  })
  assert.equal(verified.statusCode, 200, verified.body)
  const mfaAuth = { cookie: headerCookie(verified), csrfToken: verified.json().csrfToken as string }
  assert.equal(verified.json().session.idleTimeoutMinutes, 1440)
  assert.equal((await authenticateWith(app, mfaAuth)).json().authenticated, true)

  // Replaying the same TOTP code after a fresh password step is rejected.
  const replayIp = '198.51.100.22'
  const replayChallenge = await startMfa(app, replayIp)
  const replay = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/mfa/verify',
    remoteAddress: replayIp,
    headers: originHeaders(),
    payload: { challengeToken: replayChallenge.challengeToken, method: 'totp', code },
  })
  assert.equal(replay.statusCode, 401)
  assert.match(replay.json().error, /已使用/)

  // Recovery codes are accepted once, case-insensitively, and count down.
  const recoveryIp = '198.51.100.23'
  const recoveryChallenge = await startMfa(app, recoveryIp)
  const recovered = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/mfa/verify',
    remoteAddress: recoveryIp,
    headers: originHeaders(),
    payload: {
      challengeToken: recoveryChallenge.challengeToken,
      method: 'recovery',
      code: recoveryCodes[0]!.toLowerCase().replace('-', ' '),
    },
  })
  assert.equal(recovered.statusCode, 200, recovered.body)
  const afterRecovery = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/account',
    headers: originHeaders({ cookie: auth.cookie }),
  })
  assert.equal(afterRecovery.json().security.recoveryCodesRemaining, 7)

  const reuseIp = '198.51.100.24'
  const reuseChallenge = await startMfa(app, reuseIp)
  const reused = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/mfa/verify',
    remoteAddress: reuseIp,
    headers: originHeaders(),
    payload: { challengeToken: reuseChallenge.challengeToken, method: 'recovery', code: recoveryCodes[0]! },
  })
  assert.equal(reused.statusCode, 401)

  // A challenge is deleted after five failed attempts even with the right code.
  const attemptsIp = '198.51.100.25'
  const attemptsChallenge = await startMfa(app, attemptsIp)
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const failed = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/mfa/verify',
      remoteAddress: attemptsIp,
      headers: originHeaders(),
      payload: { challengeToken: attemptsChallenge.challengeToken, method: 'recovery', code: 'AAAAA-AAAAA' },
    })
    assert.equal(failed.statusCode, 401)
  }
  now += 30_000
  const afterAttempts = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/mfa/verify',
    remoteAddress: attemptsIp,
    headers: originHeaders(),
    payload: { challengeToken: attemptsChallenge.challengeToken, method: 'totp', code: totpCode(secret, currentTotpStep(now)) },
  })
  assert.equal(afterAttempts.statusCode, 401)

  // Recovery-code regeneration and MFA disable require the current password.
  const wrongRegenerate = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/account/mfa/recovery-codes/regenerate',
    headers: originHeaders({ cookie: mfaAuth.cookie, 'x-csrf-token': mfaAuth.csrfToken }),
    payload: { currentPassword: 'not-the-password' },
  })
  assert.equal(wrongRegenerate.statusCode, 401)
  const regenerate = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/account/mfa/recovery-codes/regenerate',
    headers: originHeaders({ cookie: mfaAuth.cookie, 'x-csrf-token': mfaAuth.csrfToken }),
    payload: { currentPassword: ADMIN_PASSWORD },
  })
  assert.equal(regenerate.statusCode, 200, regenerate.body)
  const newCodes = regenerate.json().recoveryCodes as string[]
  assert.equal(newCodes.length, 8)
  assert.notEqual(newCodes[0], recoveryCodes[0])

  const oldCodeIp = '198.51.100.26'
  const oldCodeChallenge = await startMfa(app, oldCodeIp)
  const oldCodeRejected = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/mfa/verify',
    remoteAddress: oldCodeIp,
    headers: originHeaders(),
    payload: { challengeToken: oldCodeChallenge.challengeToken, method: 'recovery', code: recoveryCodes[1]! },
  })
  assert.equal(oldCodeRejected.statusCode, 401)

  const wrongDisable = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/account/mfa/totp/disable',
    headers: originHeaders({ cookie: mfaAuth.cookie, 'x-csrf-token': mfaAuth.csrfToken }),
    payload: { currentPassword: 'not-the-password' },
  })
  assert.equal(wrongDisable.statusCode, 401)
  const disable = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/account/mfa/totp/disable',
    headers: originHeaders({ cookie: mfaAuth.cookie, 'x-csrf-token': mfaAuth.csrfToken }),
    payload: { currentPassword: ADMIN_PASSWORD },
  })
  assert.equal(disable.statusCode, 200, disable.body)

  // All current-password account operations share one 8-per-15-minute budget.
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const extra = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/account/mfa/totp/disable',
      headers: originHeaders({ cookie: mfaAuth.cookie, 'x-csrf-token': mfaAuth.csrfToken }),
      payload: { currentPassword: 'not-the-password' },
    })
    assert.equal(extra.statusCode, 401)
  }
  const limitedDisable = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/account/mfa/totp/disable',
    headers: originHeaders({ cookie: mfaAuth.cookie, 'x-csrf-token': mfaAuth.csrfToken }),
    payload: { currentPassword: ADMIN_PASSWORD },
  })
  assert.equal(limitedDisable.statusCode, 429)
  assert.ok(Number(limitedDisable.headers['retry-after']) > 0)
  const limitedRegenerate = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/account/mfa/recovery-codes/regenerate',
    headers: originHeaders({ cookie: mfaAuth.cookie, 'x-csrf-token': mfaAuth.csrfToken }),
    payload: { currentPassword: ADMIN_PASSWORD },
  })
  assert.equal(limitedRegenerate.statusCode, 429)

  const simpleLogin = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    remoteAddress: '198.51.100.27',
    headers: originHeaders(),
    payload: { username: 'admin', password: ADMIN_PASSWORD },
  })
  assert.equal(simpleLogin.statusCode, 200, simpleLogin.body)
  assert.ok(simpleLogin.json().user?.username)
  assert.equal(simpleLogin.json().mfaRequired, undefined)
})

test('session policy changes idle expiry and account session management revokes individual or other sessions', async (t) => {
  let now = Date.UTC(2026, 0, 2, 8, 0, 0)
  const { app } = await makeService(t, { now: () => now })
  const first = await passwordLogin(app, '198.51.100.40')
  const second = await passwordLogin(app, '198.51.100.41')
  const third = await passwordLogin(app, '198.51.100.42')

  const listed = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/account/sessions',
    headers: originHeaders({ cookie: first.cookie }),
  })
  assert.equal(listed.statusCode, 200, listed.body)
  const sessions = listed.json().sessions as Array<{ id: number; current: boolean; authMethod: string }>
  assert.equal(sessions.length, 3)
  assert.equal(sessions.filter((session) => session.current).length, 1)
  assert.ok(sessions.every((session) => session.authMethod === 'password'))

  const otherSecond = [...sessions]
    .filter((session) => !session.current)
    .sort((left, right) => left.id - right.id)[0]
  assert.ok(otherSecond)
  const revokeSecond = await app.inject({
    method: 'DELETE',
    url: `/api/v1/admin/account/sessions/${otherSecond.id}`,
    headers: originHeaders({ cookie: first.cookie, 'x-csrf-token': first.csrfToken }),
  })
  assert.equal(revokeSecond.statusCode, 200, revokeSecond.body)
  assert.equal(revokeSecond.json().current, false)

  const secondActive = await authenticateWith(app, second)
  const thirdActiveBefore = await authenticateWith(app, third)
  assert.equal(secondActive.json().authenticated, false)
  assert.equal(thirdActiveBefore.json().authenticated, true)

  const revokeOthers = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/account/sessions/revoke-others',
    headers: originHeaders({ cookie: first.cookie, 'x-csrf-token': first.csrfToken }),
    payload: {},
  })
  assert.equal(revokeOthers.statusCode, 200, revokeOthers.body)
  assert.equal(revokeOthers.json().revoked, 1)
  assert.equal((await authenticateWith(app, first)).json().authenticated, true)
  assert.equal((await authenticateWith(app, third)).json().authenticated, false)

  const invalidPolicy = await app.inject({
    method: 'PUT',
    url: '/api/v1/admin/account/session-policy',
    headers: originHeaders({ cookie: first.cookie, 'x-csrf-token': first.csrfToken }),
    payload: { idleTimeoutMinutes: 4 },
  })
  assert.equal(invalidPolicy.statusCode, 400)
  const hugePolicy = await app.inject({
    method: 'PUT',
    url: '/api/v1/admin/account/session-policy',
    headers: originHeaders({ cookie: first.cookie, 'x-csrf-token': first.csrfToken }),
    payload: { idleTimeoutMinutes: 20_000 },
  })
  assert.equal(hugePolicy.statusCode, 400)

  const policy = await app.inject({
    method: 'PUT',
    url: '/api/v1/admin/account/session-policy',
    headers: originHeaders({ cookie: first.cookie, 'x-csrf-token': first.csrfToken }),
    payload: { idleTimeoutMinutes: 30 },
  })
  assert.equal(policy.statusCode, 200, policy.body)
  assert.equal(policy.json().idleTimeoutMinutes, 30)
  assert.equal(policy.json().idleTimeoutSource, 'account')

  const account = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/account',
    headers: originHeaders({ cookie: first.cookie }),
  })
  assert.equal(account.json().security.idleTimeoutMinutes, 30)

  // Existing session immediately follows the shortened idle limit.
  now += 30 * 60 * 1000 + 1
  assert.equal((await authenticateWith(app, first)).json().authenticated, false)

  const fourth = await passwordLogin(app, '198.51.100.43')
  const session = await authenticateWith(app, fourth)
  assert.equal(session.json().authenticated, true)
  assert.equal(session.json().session.idleTimeoutMinutes, 30)
  now += 30 * 60 * 1000 + 1
  assert.equal((await authenticateWith(app, fourth)).json().authenticated, false)

  const fifth = await passwordLogin(app, '198.51.100.44')
  const reset = await app.inject({
    method: 'PUT',
    url: '/api/v1/admin/account/session-policy',
    headers: originHeaders({ cookie: fifth.cookie, 'x-csrf-token': fifth.csrfToken }),
    payload: { idleTimeoutMinutes: null },
  })
  assert.equal(reset.statusCode, 200, reset.body)
  assert.equal(reset.json().idleTimeoutMinutes, 1440)
  assert.equal(reset.json().idleTimeoutSource, 'environment')

  const revokeCurrent = await app.inject({
    method: 'DELETE',
    url: `/api/v1/admin/account/sessions/${fifthCookieId(await app.inject({
      method: 'GET',
      url: '/api/v1/admin/account/sessions',
      headers: originHeaders({ cookie: fifth.cookie }),
    }))}`,
    headers: originHeaders({ cookie: fifth.cookie, 'x-csrf-token': fifth.csrfToken }),
  })
  assert.equal(revokeCurrent.statusCode, 200, revokeCurrent.body)
  assert.equal(revokeCurrent.json().current, true)
  assert.equal((await authenticateWith(app, fifth)).json().authenticated, false)
})

function fifthCookieId(response: LightMyRequestResponse) {
  const current = (response.json().sessions as Array<{ id: number; current: boolean }>).find((session) => session.current)
  assert.ok(current)
  return current.id
}

test('passkeys can register, sign in without a password, serve as MFA, and be deleted', async (t) => {
  let now = Date.UTC(2026, 0, 3, 9, 0, 0)
  const { app } = await makeService(t, { now: () => now })
  const auth = await passwordLogin(app)
  const rpId = new URL(ADMIN_ORIGIN).hostname
  const passkey = softwarePasskey(rpId, ADMIN_ORIGIN)

  const noCsrfOptions = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/account/passkeys/options',
    headers: originHeaders({ cookie: auth.cookie }),
    payload: {},
  })
  assert.equal(noCsrfOptions.statusCode, 403)

  const options = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/account/passkeys/options',
    headers: originHeaders({ cookie: auth.cookie, 'x-csrf-token': auth.csrfToken }),
    payload: {},
  })
  assert.equal(options.statusCode, 200, options.body)
  const optionsBody = options.json()
  assert.equal(optionsBody.publicKey.rp.id, rpId)
  assert.equal(optionsBody.publicKey.authenticatorSelection.userVerification, 'required')
  assert.ok(optionsBody.publicKey.pubKeyCredParams.some((item: { alg: number }) => item.alg === -7))
  const noUvRegistration = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/account/passkeys',
    headers: originHeaders({ cookie: auth.cookie, 'x-csrf-token': auth.csrfToken }),
    payload: {
      challengeId: optionsBody.challengeId,
      label: '本机通行密钥',
      response: passkey.registrationResponse(optionsBody.publicKey.challenge, false),
    },
  })
  assert.equal(noUvRegistration.statusCode, 400)
  assert.match(noUvRegistration.body, /用户验证/)
  const registration = passkey.registrationResponse(optionsBody.publicKey.challenge)
  const finish = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/account/passkeys',
    headers: originHeaders({ cookie: auth.cookie, 'x-csrf-token': auth.csrfToken }),
    payload: { challengeId: optionsBody.challengeId, label: '本机通行密钥', response: registration },
  })
  assert.equal(finish.statusCode, 201, finish.body)
  assert.equal(finish.json().passkey.label, '本机通行密钥')
  assert.equal(finish.json().passkey.id > 0, true)

  const list = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/account/passkeys',
    headers: originHeaders({ cookie: auth.cookie }),
  })
  assert.equal(list.json().passkeys.length, 1)
  const account = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/account',
    headers: originHeaders({ cookie: auth.cookie }),
  })
  assert.equal(account.json().security.passkeyCount, 1)

  const badOptions = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/passkey/options',
    remoteAddress: '198.51.100.50',
    headers: originHeaders(),
    payload: {},
  })
  assert.equal(badOptions.statusCode, 200, badOptions.body)
  assert.equal(badOptions.json().publicKey.allowCredentials[0].id, passkey.credentialIdB64)

  // Wrong challenge is rejected but the attempt can be retried with the real one.
  const loginOptions = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/passkey/options',
    remoteAddress: '198.51.100.51',
    headers: originHeaders(),
    payload: {},
  })
  assert.equal(loginOptions.statusCode, 200, loginOptions.body)
  const loginBody = loginOptions.json()
  assert.equal(loginBody.publicKey.userVerification, 'required')
  const wrongChallenge = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/passkey/verify',
    remoteAddress: '198.51.100.51',
    headers: originHeaders(),
    payload: {
      challengeId: loginBody.challengeId,
      credential: passkey.assertionResponse('definitely-the-wrong-challenge'),
    },
  })
  assert.equal(wrongChallenge.statusCode, 400)

  const noUvAssertion = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/passkey/verify',
    remoteAddress: '198.51.100.51',
    headers: originHeaders(),
    payload: {
      challengeId: loginBody.challengeId,
      credential: passkey.assertionResponse(loginBody.publicKey.challenge, undefined, false),
    },
  })
  assert.equal(noUvAssertion.statusCode, 400)
  assert.match(noUvAssertion.body, /用户验证/)

  const assertion = passkey.assertionResponse(loginBody.publicKey.challenge)
  const verified = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/passkey/verify',
    remoteAddress: '198.51.100.51',
    headers: originHeaders(),
    payload: { challengeId: loginBody.challengeId, credential: assertion },
  })
  assert.equal(verified.statusCode, 200, verified.body)
  const passkeyAuth = { cookie: headerCookie(verified), csrfToken: verified.json().csrfToken as string }
  assert.equal((await authenticateWith(app, passkeyAuth)).json().authenticated, true)

  // Replaying the same WebAuthn challenge fails.
  const replay = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/passkey/verify',
    remoteAddress: '198.51.100.51',
    headers: originHeaders(),
    payload: { challengeId: loginBody.challengeId, credential: assertion },
  })
  assert.equal(replay.statusCode, 401)

  // A reused authenticator counter is rejected as a possible clone.
  const counterOptions = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/passkey/options',
    remoteAddress: '198.51.100.52',
    headers: originHeaders(),
    payload: {},
  })
  const counterBody = counterOptions.json()
  const staleCounter = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/passkey/verify',
    remoteAddress: '198.51.100.52',
    headers: originHeaders(),
    payload: {
      challengeId: counterBody.challengeId,
      credential: passkey.assertionResponse(counterBody.publicKey.challenge, 2),
    },
  })
  assert.equal(staleCounter.statusCode, 400)
  assert.match(staleCounter.json().error, /计数器/)
  const freshCounter = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/passkey/verify',
    remoteAddress: '198.51.100.52',
    headers: originHeaders(),
    payload: {
      challengeId: counterBody.challengeId,
      credential: passkey.assertionResponse(counterBody.publicKey.challenge, 4),
    },
  })
  assert.equal(freshCounter.statusCode, 200, freshCounter.body)

  // Register TOTP and use the passkey as the second factor.
  const totp = await enrollTotp(app, auth, () => now)
  now += 30_000
  const mfaIp = '198.51.100.53'
  const challenge = await startMfa(app, mfaIp)
  assert.ok(challenge.methods.includes('passkey'))
  const mfaOptions = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/mfa/passkey/options',
    remoteAddress: mfaIp,
    headers: originHeaders(),
    payload: { challengeToken: challenge.challengeToken },
  })
  assert.equal(mfaOptions.statusCode, 200, mfaOptions.body)
  const mfaOptionsBody = mfaOptions.json()
  assert.equal(mfaOptionsBody.publicKey.userVerification, 'required')
  const mfaVerify = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/mfa/passkey/verify',
    remoteAddress: mfaIp,
    headers: originHeaders(),
    payload: {
      challengeToken: challenge.challengeToken,
      challengeId: mfaOptionsBody.challengeId,
      credential: passkey.assertionResponse(mfaOptionsBody.publicKey.challenge),
    },
  })
  assert.equal(mfaVerify.statusCode, 200, mfaVerify.body)
  assert.equal(mfaVerify.json().user.username, 'admin')

  // The password + passkey MFA path leaves a session; the TOTP secret is still valid.
  assert.ok(totp.secret)

  const remove = await app.inject({
    method: 'DELETE',
    url: `/api/v1/admin/account/passkeys/${finish.json().passkey.id}`,
    headers: originHeaders({ cookie: auth.cookie, 'x-csrf-token': auth.csrfToken }),
  })
  assert.equal(remove.statusCode, 204)
  const afterRemove = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/account',
    headers: originHeaders({ cookie: auth.cookie }),
  })
  assert.equal(afterRemove.json().security.passkeyCount, 0)
  const noPasskeys = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/passkey/options',
    remoteAddress: '198.51.100.54',
    headers: originHeaders(),
    payload: {},
  })
  assert.equal(noPasskeys.statusCode, 400)
})

test('OIDC authorization-code + PKCE flow issues an admin session and rejects disallowed or tampered callbacks', async (t) => {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const publicJwk = publicKey.export({ format: 'jwk' }) as Record<string, unknown>
  const clientId = 'northframe-admin'
  const clientSecret = 'oidc-test-secret'
  let expectedChallenge = ''
  let nonce = ''
  let claimOverrides: Record<string, unknown> = {}
  let lastTokenBody = ''

  function sendJson(response: ServerResponse, status: number, value: unknown) {
    response.writeHead(status, { 'content-type': 'application/json' })
    response.end(JSON.stringify(value))
  }
  async function readBody(request: IncomingMessage) {
    const chunks: Buffer[] = []
    for await (const chunk of request) chunks.push(Buffer.from(chunk))
    return Buffer.concat(chunks).toString('utf8')
  }

  let issuer = ''
  const server = createServer(async (request, response) => {
    const url = new URL(request.url ?? '/', issuer)
    try {
      if (request.method === 'GET' && url.pathname === '/.well-known/openid-configuration') {
        sendJson(response, 200, {
          issuer,
          authorization_endpoint: `${issuer}/authorize`,
          token_endpoint: `${issuer}/token`,
          jwks_uri: `${issuer}/jwks`,
        })
        return
      }
      if (request.method === 'GET' && url.pathname === '/jwks') {
        sendJson(response, 200, { keys: [{ ...publicJwk, kid: 'test-key', use: 'sig', alg: 'RS256' }] })
        return
      }
      if (request.method === 'POST' && url.pathname === '/token') {
        lastTokenBody = await readBody(request)
        const body = new URLSearchParams(lastTokenBody)
        const basic = request.headers.authorization ?? ''
        const expectedBasic = Buffer.from(`${clientId}:${clientSecret}`).toString('base64')
        if (basic !== `Basic ${expectedBasic}` || body.get('grant_type') !== 'authorization_code'
          || body.get('code') !== 'test-code' || body.get('client_id') !== clientId) {
          sendJson(response, 400, { error: 'invalid_request' })
          return
        }
        const verifier = body.get('code_verifier') ?? ''
        const challenge = createHash('sha256').update(verifier).digest('base64url')
        if (!verifier || challenge !== expectedChallenge) {
          sendJson(response, 400, { error: 'invalid_grant' })
          return
        }
        const nowSeconds = Math.floor(Date.now() / 1000)
        const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid: 'test-key' })).toString('base64url')
        const payload = Buffer.from(JSON.stringify({
          iss: issuer,
          aud: clientId,
          sub: 'user-1',
          email: 'owner@example.com',
          email_verified: true,
          name: 'Owner',
          groups: ['admins'],
          nonce,
          iat: nowSeconds,
          exp: nowSeconds + 300,
          ...claimOverrides,
        })).toString('base64url')
        const signature = cryptoSign('sha256', Buffer.from(`${header}.${payload}`), privateKey).toString('base64url')
        sendJson(response, 200, {
          token_type: 'Bearer',
          access_token: 'unused',
          expires_in: 300,
          id_token: `${header}.${payload}.${signature}`,
        })
        return
      }
      sendJson(response, 404, { error: 'not_found' })
    } catch {
      sendJson(response, 500, { error: 'server_error' })
    }
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address() as AddressInfo
  issuer = `http://127.0.0.1:${address.port}`
  t.after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()))
  })

  const { app, storageRoot } = await makeService(t, {
    env: {
      NORTHFRAME_OIDC_ENABLED: 'true',
      NORTHFRAME_OIDC_ISSUER: issuer,
      NORTHFRAME_OIDC_CLIENT_ID: clientId,
      NORTHFRAME_OIDC_CLIENT_SECRET: clientSecret,
      NORTHFRAME_OIDC_ALLOWED_EMAILS: 'owner@example.com',
      NORTHFRAME_OIDC_ALLOWED_GROUPS: 'admins',
      NORTHFRAME_OIDC_LABEL: 'Authentik',
    },
  })

  const config = await app.inject({
    method: 'GET',
    url: '/api/v1/auth/config',
    headers: { host: ADMIN_HOST },
  })
  assert.equal(config.statusCode, 200, config.body)
  assert.deepEqual(config.json(), {
    configured: true,
    oidc: { enabled: true, label: 'Authentik' },
    passkeyLoginAvailable: false,
  })

  const publicConfig = await app.inject({
    method: 'GET',
    url: '/api/v1/auth/config',
    headers: { host: 'localhost:3000' },
  })
  assert.equal(publicConfig.statusCode, 404)

  async function beginOidc(remoteAddress = '198.51.100.60') {
    const start = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/oidc/start',
      remoteAddress,
      headers: { host: ADMIN_HOST },
    })
    assert.equal(start.statusCode, 302, start.body)
    const location = new URL(String(start.headers.location))
    assert.equal(location.origin + location.pathname, `${issuer}/authorize`)
    assert.equal(location.searchParams.get('client_id'), clientId)
    assert.equal(location.searchParams.get('redirect_uri'), `${ADMIN_ORIGIN}/api/v1/auth/oidc/callback`)
    assert.equal(location.searchParams.get('response_type'), 'code')
    assert.equal(location.searchParams.get('scope'), 'openid profile email')
    assert.equal(location.searchParams.get('code_challenge_method'), 'S256')
    expectedChallenge = location.searchParams.get('code_challenge') ?? ''
    nonce = location.searchParams.get('nonce') ?? ''
    const raw = start.headers['set-cookie']
    const cookies = (Array.isArray(raw) ? raw : raw ? [raw] : [])
    const stateCookie = cookies.find((value) => value.startsWith('nf_oidc='))
    assert.ok(stateCookie, 'OIDC state cookie is set')
    assert.match(stateCookie, /HttpOnly/i)
    assert.match(stateCookie, /SameSite=Lax/i)
    assert.match(stateCookie, /Path=\//i)
    return {
      state: location.searchParams.get('state') ?? '',
      cookie: stateCookie.split(';', 1)[0] ?? '',
    }
  }

  const first = await beginOidc()
  const success = await app.inject({
    method: 'GET',
    url: `/api/v1/auth/oidc/callback?code=test-code&state=${encodeURIComponent(first.state)}`,
    remoteAddress: '198.51.100.60',
    headers: { host: ADMIN_HOST, cookie: first.cookie },
  })
  assert.equal(success.statusCode, 302, success.body)
  assert.equal(success.headers.location, `${ADMIN_ORIGIN}/`)
  const sessionCookie = setCookiePairs(success)
    .filter((pair) => pair.startsWith('nf_admin=') || pair.startsWith('nf_csrf='))
    .join('; ')
  assert.match(sessionCookie, /nf_admin=/)
  assert.match(sessionCookie, /nf_csrf=/)
  assert.match(lastTokenBody, /code_verifier=/)
  const session = await app.inject({
    method: 'GET',
    url: '/api/v1/auth/session',
    headers: originHeaders({ cookie: sessionCookie }),
  })
  assert.equal(session.json().authenticated, true)
  assert.equal(session.json().user.username, 'admin')

  const database = new DatabaseSync(path.join(storageRoot, 'northframe.db'))
  const audit = database.prepare("SELECT actor, action, target FROM audit_log WHERE action = 'auth.login.oidc'").get() as
    { actor: string; action: string; target: string } | undefined
  database.close()
  assert.ok(audit)
  assert.equal(audit.actor, 'admin')
  assert.equal(audit.action, 'auth.login.oidc')
  assert.equal(audit.target, 'sso')

  // Tampered state fails closed without issuing a session.
  const tampered = await beginOidc('198.51.100.61')
  const mismatch = await app.inject({
    method: 'GET',
    url: `/api/v1/auth/oidc/callback?code=test-code&state=wrong-state`,
    remoteAddress: '198.51.100.61',
    headers: { host: ADMIN_HOST, cookie: tampered.cookie },
  })
  assert.equal(mismatch.statusCode, 302)
  assert.match(String(mismatch.headers.location), /auth_error=oidc_failed/)
  assert.equal(setCookiePairs(mismatch).some((pair) => pair.startsWith('nf_admin=')), false)

  // Missing state cookie is rejected even with a syntactically valid state.
  const noCookie = await app.inject({
    method: 'GET',
    url: `/api/v1/auth/oidc/callback?code=test-code&state=${encodeURIComponent(tampered.state)}`,
    remoteAddress: '198.51.100.62',
    headers: { host: ADMIN_HOST },
  })
  assert.equal(noCookie.statusCode, 302)
  assert.match(String(noCookie.headers.location), /auth_error=oidc_failed/)

  // Provider access_denied maps to a distinct error code.
  const denied = await app.inject({
    method: 'GET',
    url: '/api/v1/auth/oidc/callback?error=access_denied',
    remoteAddress: '198.51.100.63',
    headers: { host: ADMIN_HOST },
  })
  assert.equal(denied.statusCode, 302)
  assert.match(String(denied.headers.location), /auth_error=oidc_denied/)

  // Identity not on the allow-list never receives a session.
  claimOverrides = { email: 'intruder@example.com', groups: ['other-group'] }
  const disallowed = await beginOidc('198.51.100.64')
  const rejected = await app.inject({
    method: 'GET',
    url: `/api/v1/auth/oidc/callback?code=test-code&state=${encodeURIComponent(disallowed.state)}`,
    remoteAddress: '198.51.100.64',
    headers: { host: ADMIN_HOST, cookie: disallowed.cookie },
  })
  assert.equal(rejected.statusCode, 302)
  assert.match(String(rejected.headers.location), /auth_error=oidc_failed/)
  assert.equal(setCookiePairs(rejected).some((pair) => pair.startsWith('nf_admin=')), false)

  async function callbackWithClaims(overrides: Record<string, unknown>, remoteAddress: string) {
    claimOverrides = overrides
    const flow = await beginOidc(remoteAddress)
    return app.inject({
      method: 'GET',
      url: `/api/v1/auth/oidc/callback?code=test-code&state=${encodeURIComponent(flow.state)}`,
      remoteAddress,
      headers: { host: ADMIN_HOST, cookie: flow.cookie },
    })
  }

  // Email allow-list matching requires a boolean email_verified=true claim.
  const missingVerified = await callbackWithClaims(
    { email_verified: undefined, groups: ['other-group'] },
    '198.51.100.65',
  )
  assert.equal(missingVerified.statusCode, 302)
  assert.match(String(missingVerified.headers.location), /auth_error=oidc_failed/)
  assert.equal(setCookiePairs(missingVerified).some((pair) => pair.startsWith('nf_admin=')), false)

  const nonBooleanVerified = await callbackWithClaims({ email_verified: 'true' }, '198.51.100.66')
  assert.equal(nonBooleanVerified.statusCode, 302)
  assert.match(String(nonBooleanVerified.headers.location), /auth_error=oidc_failed/)
  assert.equal(setCookiePairs(nonBooleanVerified).some((pair) => pair.startsWith('nf_admin=')), false)

  // Group allow-listing remains independent of the email verification claim.
  const groupAllowed = await callbackWithClaims(
    { email: 'intruder@example.com', email_verified: undefined, groups: ['admins'] },
    '198.51.100.67',
  )
  assert.equal(groupAllowed.statusCode, 302, groupAllowed.body)
  assert.equal(groupAllowed.headers.location, `${ADMIN_ORIGIN}/`)
  assert.ok(setCookiePairs(groupAllowed).some((pair) => pair.startsWith('nf_admin=')))
})

test('OIDC is disabled by default and configuration fails closed on unsafe or incomplete settings', async (t) => {
  const { app } = await makeService(t)
  const config = await app.inject({
    method: 'GET',
    url: '/api/v1/auth/config',
    headers: { host: ADMIN_HOST },
  })
  assert.deepEqual(config.json(), {
    configured: true,
    oidc: { enabled: false, label: 'SSO' },
    passkeyLoginAvailable: false,
  })
  const start = await app.inject({
    method: 'GET',
    url: '/api/v1/auth/oidc/start',
    headers: { host: ADMIN_HOST },
  })
  assert.equal(start.statusCode, 404)

  const base = {
    NODE_ENV: 'test',
    NORTHFRAME_PUBLIC_ORIGIN: PUBLIC_ORIGIN,
    NORTHFRAME_ADMIN_ORIGIN: ADMIN_ORIGIN,
    NORTHFRAME_ADMIN_USERNAME: 'admin',
    NORTHFRAME_ADMIN_PASSWORD_HASH: ADMIN_HASH,
    NORTHFRAME_OIDC_ENABLED: 'true',
    NORTHFRAME_OIDC_ISSUER: 'https://id.example',
    NORTHFRAME_OIDC_CLIENT_ID: 'client',
  }
  assert.throws(() => loadConfig({ ...base }), /ALLOWED_EMAILS or NORTHFRAME_OIDC_ALLOWED_GROUPS/)
  assert.throws(
    () => loadConfig({ ...base, NORTHFRAME_OIDC_ALLOWED_EMAILS: 'owner@example.com', NODE_ENV: 'production', NORTHFRAME_PUBLIC_ORIGIN: 'https://blog.example', NORTHFRAME_ADMIN_ORIGIN: 'https://admin.example', NORTHFRAME_OIDC_ISSUER: 'http://id.example' }),
    /HTTPS/,
  )
  assert.throws(
    () => loadConfig({
      ...base,
      NORTHFRAME_OIDC_ALLOWED_EMAILS: 'owner@example.com',
      NORTHFRAME_OIDC_REDIRECT_URI: 'https://other.example/api/v1/auth/oidc/callback',
    }),
    /admin origin/,
  )
  assert.throws(
    () => loadConfig({
      NODE_ENV: 'test',
      NORTHFRAME_ADMIN_IDLE_TIMEOUT_MINUTES: '600',
      NORTHFRAME_ADMIN_ABSOLUTE_TIMEOUT_HOURS: '1',
    }),
    /cannot exceed/,
  )
  const valid = loadConfig({
    ...base,
    NORTHFRAME_OIDC_ALLOWED_EMAILS: 'owner@example.com, Admin@Example.com',
  })
  assert.equal(valid.oidc.enabled, true)
  assert.deepEqual(valid.oidc.allowedEmails, ['owner@example.com', 'admin@example.com'])
  assert.equal(valid.oidc.redirectUri, `${ADMIN_ORIGIN}/api/v1/auth/oidc/callback`)
  assert.equal(valid.admin.idleTimeoutMinutes, 1440)
  assert.equal(valid.admin.absoluteTimeoutHours, 168)
})
