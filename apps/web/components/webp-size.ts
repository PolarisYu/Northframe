/** Bytes needed to cover the RIFF header and any WebP size field. */
const HEADER_BYTES = 64

interface ImageSize {
  width: number
  height: number
}

function ascii(bytes: Uint8Array, start: number) {
  return String.fromCharCode(bytes[start] ?? 0, bytes[start + 1] ?? 0, bytes[start + 2] ?? 0, bytes[start + 3] ?? 0)
}

/**
 * Read intrinsic dimensions from a WebP header without decoding pixels.
 * Supports the lossy (VP8), lossless (VP8L) and extended (VP8X) containers.
 */
export function webpSize(buffer: ArrayBuffer): ImageSize | null {
  const bytes = new Uint8Array(buffer)
  if (bytes.length < 30 || ascii(bytes, 0) !== 'RIFF' || ascii(bytes, 8) !== 'WEBP') return null
  const chunk = ascii(bytes, 12)
  if (chunk === 'VP8 ') {
    // Key-frame start code proves the frame header is present.
    if (bytes[23] !== 0x9d || bytes[24] !== 0x01 || bytes[25] !== 0x2a) return null
    const width = ((bytes[26] ?? 0) | ((bytes[27] ?? 0) << 8)) & 0x3fff
    const height = ((bytes[28] ?? 0) | ((bytes[29] ?? 0) << 8)) & 0x3fff
    return width && height ? { width, height } : null
  }
  if (chunk === 'VP8L') {
    if (bytes[20] !== 0x2f) return null
    const bits = (bytes[21] ?? 0) | ((bytes[22] ?? 0) << 8) | ((bytes[23] ?? 0) << 16) | ((bytes[24] ?? 0) << 24)
    return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 }
  }
  if (chunk === 'VP8X') {
    const width = ((bytes[24] ?? 0) | ((bytes[25] ?? 0) << 8) | ((bytes[26] ?? 0) << 16)) + 1
    const height = ((bytes[27] ?? 0) | ((bytes[28] ?? 0) << 8) | ((bytes[29] ?? 0) << 16)) + 1
    return { width, height }
  }
  return null
}

/** Fetch only the leading bytes of a same-origin image to obtain its ratio. */
export async function fetchImageRatio(url: string, signal: AbortSignal): Promise<number | null> {
  try {
    const response = await fetch(url, {
      headers: { Range: `bytes=0-${HEADER_BYTES - 1}` },
      signal,
      credentials: 'same-origin',
    })
    if (!response.ok) return null
    const size = webpSize(await response.arrayBuffer())
    return size && size.width > 0 ? size.height / size.width : null
  } catch {
    return null
  }
}
