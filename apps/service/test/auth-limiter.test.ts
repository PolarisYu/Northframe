import assert from 'node:assert/strict'
import test from 'node:test'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { AuthService } from '../src/auth'
import { loadConfig } from '../src/config'
import type { openDatabase } from '../src/database'
import { hashPassword } from '../src/password'
import { BoundedRateLimiter } from '../src/rate-limit'

class InspectLimiter extends BoundedRateLimiter {
  readonly keys: string[] = []

  override consume(key: string, limit: number, windowMs: number) {
    this.keys.push(key)
    return super.consume(key, limit, windowMs)
  }
}

test('a blocked IP returns before creating account-specific limiter keys', async () => {
  const passwordHash = await hashPassword('limiter-test-password')
  const config = loadConfig({
    NODE_ENV: 'test',
    NORTHFRAME_PUBLIC_ORIGIN: 'http://localhost:5173',
    NORTHFRAME_ADMIN_ORIGIN: 'http://127.0.0.1:5173',
    NORTHFRAME_ADMIN_USERNAME: 'admin',
    NORTHFRAME_ADMIN_PASSWORD_HASH: passwordHash,
  })
  const database = {
    getMetadata: () => undefined,
    setMetadata: () => undefined,
    getAdminAccount: () => undefined,
    clearAdminAccount: () => undefined,
    clearAuthFactors: () => undefined,
    revokeAllSessions: () => undefined,
    deleteExpiredSessions: () => undefined,
    pruneChallenges: () => undefined,
  } as unknown as ReturnType<typeof openDatabase>
  const limiter = new InspectLimiter()
  const auth = new AuthService(config, database, limiter)
  const ip = '203.0.113.10'

  for (let attempt = 0; attempt < 20; attempt += 1) {
    limiter.consume(`login-ip:${ip}`, 20, 15 * 60 * 1000)
  }
  limiter.keys.length = 0

  const reply = {
    statusCode: 200,
    code(statusCode: number) {
      this.statusCode = statusCode
      return this
    },
    header() { return this },
    send(payload: unknown) { return payload },
  } as unknown as FastifyReply
  const request = { ip, cookies: {} } as FastifyRequest
  await auth.login('attacker-controlled-username', 'invalid', request, reply)

  assert.equal(reply.statusCode, 429)
  assert.equal(limiter.keys.filter((key) => key.startsWith('login-account:')).length, 0)
  assert.equal(limiter.keys.filter((key) => key === `login-ip:${ip}`).length, 1)
})

test('login uses bounded IP, subnet and account buckets rather than a global lock', async () => {
  const passwordHash = await hashPassword('limiter-test-password')
  const config = loadConfig({
    NODE_ENV: 'test',
    NORTHFRAME_PUBLIC_ORIGIN: 'http://localhost:5173',
    NORTHFRAME_ADMIN_ORIGIN: 'http://127.0.0.1:5173',
    NORTHFRAME_ADMIN_USERNAME: 'admin',
    NORTHFRAME_ADMIN_PASSWORD_HASH: passwordHash,
  })
  const database = {
    getMetadata: () => undefined,
    setMetadata: () => undefined,
    getAdminAccount: () => undefined,
    clearAdminAccount: () => undefined,
    clearAuthFactors: () => undefined,
    revokeAllSessions: () => undefined,
    deleteExpiredSessions: () => undefined,
    pruneChallenges: () => undefined,
  } as unknown as ReturnType<typeof openDatabase>
  const limiter = new InspectLimiter()
  const auth = new AuthService(config, database, limiter)
  const reply = {
    statusCode: 200,
    code(statusCode: number) {
      this.statusCode = statusCode
      return this
    },
    header() { return this },
    send(payload: unknown) { return payload },
  } as unknown as FastifyReply
  await auth.login('admin', 'wrong-password', { ip: '203.0.113.10', cookies: {} } as FastifyRequest, reply)
  assert.equal(reply.statusCode, 401)
  assert.deepEqual(limiter.keys, [
    'login-ip:203.0.113.10',
    'login-subnet:203.0.113.0/24',
    'login-account:203.0.113.10:admin',
  ])
})
