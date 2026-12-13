import assert from 'node:assert/strict'
import test from 'node:test'
import { webpSize } from '../components/webp-size'

function header(fourcc: string, size: number) {
  const bytes = new Uint8Array(size)
  const write = (text: string, at: number) => {
    for (let i = 0; i < text.length; i++) bytes[at + i] = text.charCodeAt(i)
  }
  write('RIFF', 0)
  write('WEBP', 8)
  write(fourcc, 12)
  return bytes
}

test('reads lossy VP8 dimensions from the frame header', () => {
  const bytes = header('VP8 ', 30)
  bytes[23] = 0x9d
  bytes[24] = 0x01
  bytes[25] = 0x2a
  bytes[26] = 642 & 0xff
  bytes[27] = 642 >> 8
  bytes[28] = 960 & 0xff
  bytes[29] = 960 >> 8
  assert.deepEqual(webpSize(bytes.buffer), { width: 642, height: 960 })
})

test('reads lossless VP8L dimensions from the packed bit field', () => {
  const bytes = header('VP8L', 30)
  bytes[20] = 0x2f
  const bits = ((960 - 1) << 14) | (640 - 1)
  bytes[21] = bits & 0xff
  bytes[22] = (bits >> 8) & 0xff
  bytes[23] = (bits >> 16) & 0xff
  bytes[24] = (bits >> 24) & 0xff
  assert.deepEqual(webpSize(bytes.buffer), { width: 640, height: 960 })
})

test('reads extended VP8X canvas dimensions', () => {
  const bytes = header('VP8X', 30)
  const width = 1600 - 1
  const height = 900 - 1
  bytes[24] = width & 0xff
  bytes[25] = (width >> 8) & 0xff
  bytes[26] = (width >> 16) & 0xff
  bytes[27] = height & 0xff
  bytes[28] = (height >> 8) & 0xff
  bytes[29] = (height >> 16) & 0xff
  assert.deepEqual(webpSize(bytes.buffer), { width: 1600, height: 900 })
})

test('rejects non-WebP, truncated and malformed headers', () => {
  assert.equal(webpSize(new Uint8Array(64).buffer), null)
  assert.equal(webpSize(new Uint8Array(12).buffer), null)
  const wrongChunk = header('JUNK', 30)
  assert.equal(webpSize(wrongChunk.buffer), null)
  const noStartCode = header('VP8 ', 30)
  assert.equal(webpSize(noStartCode.buffer), null)
})
