import assert from 'node:assert/strict'
import test from 'node:test'
import {
  base32Decode,
  base32Encode,
  generateRecoveryCodes,
  hashRecoveryCode,
  normalizeRecoveryCode,
  otpauthUri,
  totpCode,
  verifyTotp,
} from '../src/totp'

test('base32 round-trips arbitrary bytes', () => {
  const bytes = Buffer.from('12345678901234567890')
  const encoded = base32Encode(bytes)
  assert.equal(encoded, 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ')
  assert.deepEqual(base32Decode(encoded), bytes)
  assert.throws(() => base32Decode('not base32!'))
})

test('TOTP matches RFC 6238 SHA-1 vectors truncated to six digits', () => {
  const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'
  const vectors: Array<[number, string]> = [
    [59, '287082'],
    [1_111_111_109, '081804'],
    [1_234_567_890, '005924'],
    [2_000_000_000, '279037'],
  ]
  for (const [seconds, expected] of vectors) {
    const step = Math.floor(seconds / 30)
    assert.equal(totpCode(secret, step), expected, `t=${seconds}`)
    assert.equal(verifyTotp(secret, expected, seconds * 1000), step)
  }
})

test('TOTP verification accepts one step of clock drift and rejects invalid codes', () => {
  const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'
  const now = 1_700_000_000_000
  const step = Math.floor(now / 30_000)
  const previous = totpCode(secret, step - 1)
  const current = totpCode(secret, step)
  const next = totpCode(secret, step + 1)
  assert.equal(verifyTotp(secret, current, now), step)
  assert.equal(verifyTotp(secret, previous, now), step - 1)
  assert.equal(verifyTotp(secret, next, now), step + 1)
  assert.equal(verifyTotp(secret, '000000', now), null)
  assert.equal(verifyTotp(secret, '12345', now), null)
  assert.equal(verifyTotp(secret, 'abcdef', now), null)
})

test('otpauth URI and recovery codes are well formed', () => {
  const uri = otpauthUri({ issuer: 'Northframe', account: 'admin', secret: 'JBSWY3DPEHPK3PXP' })
  assert.match(uri, /^otpauth:\/\/totp\/Northframe:admin\?/)
  const parsed = new URL(uri)
  assert.equal(parsed.searchParams.get('secret'), 'JBSWY3DPEHPK3PXP')
  assert.equal(parsed.searchParams.get('issuer'), 'Northframe')
  assert.equal(parsed.searchParams.get('digits'), '6')

  const codes = generateRecoveryCodes(8)
  assert.equal(codes.length, 8)
  assert.equal(new Set(codes).size, 8)
  for (const code of codes) {
    assert.match(code, /^[A-Z2-7]{5}-[A-Z2-7]{5}$/)
    assert.equal(normalizeRecoveryCode(code.toLowerCase().replace('-', ' ')), code.replace('-', ''))
    assert.match(hashRecoveryCode(code), /^[a-f0-9]{64}$/)
  }
  assert.equal(hashRecoveryCode(codes[0]!.toLowerCase().replace('-', '')), hashRecoveryCode(codes[0]!))
})
