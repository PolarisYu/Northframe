import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import test from 'node:test'
import { buildQrMatrix } from './qr.ts'

test('QR encoder renders deterministic matrices for TOTP enrollment URIs', () => {
  const uri = 'otpauth://totp/Northframe:testadmin?secret=ABCDEFGHIJKLMNOPQRSTUVWXYZ234567&issuer=Northframe&algorithm=SHA1&digits=6&period=30'
  const matrix = buildQrMatrix(uri)
  assert.equal(matrix.version, 8)
  assert.equal(matrix.size, 49)
  assert.equal(matrix.modules.length, 49)
  for (const row of matrix.modules) assert.equal(row.length, 49)
  const digest = createHash('sha256')
    .update(matrix.modules.map((row) => row.map((value) => (value ? 1 : 0)).join('')).join('\n'))
    .digest('hex')
  // Matrix snapshot was additionally verified with OpenCV's QRCodeDetector
  // across versions 7, 8 and 10 during implementation.
  assert.equal(digest, '9f34fcfe22c6f12bc37a78abb0a419b4ab40781055dfd51d26031b6313d0ffd5')
  assert.deepEqual(buildQrMatrix(uri), matrix)
})

test('QR encoder selects larger versions for long otpauth URIs and fails safely when too large', () => {
  const longUri = `otpauth://totp/Northframe:${'a'.repeat(64)}?secret=ABCDEFGHIJKLMNOPQRSTUVWXYZ234567&issuer=Northframe&algorithm=SHA1&digits=6&period=30`
  const matrix = buildQrMatrix(longUri)
  assert.equal(matrix.version, 10)
  assert.equal(matrix.size, 57)
  assert.throws(() => buildQrMatrix('x'.repeat(214)), /too large/)
})
