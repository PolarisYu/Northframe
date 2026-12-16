import assert from 'node:assert/strict'
import test from 'node:test'
import {
  hashArticlePassword,
  hashPassword,
  parsePasswordHash,
  randomToken,
  tokenDigest,
  verifyArticlePassword,
  verifyPassword,
} from '../src/password'

test('scrypt password hashes verify the correct password and reject others', async () => {
  const password = 'correct horse battery staple'
  const encoded = await hashPassword(password)
  const parameters = parsePasswordHash(encoded)
  assert.equal(parameters.n, 32_768)
  assert.equal(parameters.salt.length, 16)
  assert.equal(parameters.digest.length, 64)
  assert.equal(await verifyPassword(password, encoded), true)
  assert.equal(await verifyPassword('incorrect password', encoded), false)
  assert.notEqual(await hashPassword(password), encoded)
})

test('article passwords require at least twelve characters', async () => {
  await assert.rejects(() => hashArticlePassword('elevenchars'), /12-256/)
  const encoded = await hashArticlePassword('twelve-chars')
  assert.equal(await verifyArticlePassword('twelve-chars', encoded), true)
  assert.equal(await verifyArticlePassword('elevenchars', encoded), false)
})

test('malformed hashes and token/session raw values are not used as storage keys', async () => {
  assert.throws(() => parsePasswordHash('scrypt$invalid'))
  const encoded = await hashPassword('work-factor-check')
  assert.throws(() => parsePasswordHash(encoded.replace('N=32768', 'N=65536')))
  assert.throws(() => parsePasswordHash(encoded.replace('N=32768', 'N=131072')))
  const first = randomToken()
  const second = randomToken()
  assert.notEqual(first, second)
  assert.equal(first.length >= 40, true)
  assert.notEqual(tokenDigest(first), first)
  assert.equal(tokenDigest(first), tokenDigest(first))
})
