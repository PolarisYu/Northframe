const GZIP_THRESHOLD_BYTES = 16 * 1024

export interface EncodedArticleSaveBody {
  body: string | ArrayBuffer
  contentEncoding: 'gzip' | null
}

/**
 * Compress large published-article saves so they cross tunnels and proxies as a
 * small payload. Small saves stay uncompressed to avoid needless overhead, and
 * any missing/failed CompressionStream falls back to the plain JSON body.
 */
export async function encodeArticleSaveBody(content: string): Promise<EncodedArticleSaveBody> {
  const payload = JSON.stringify({ content })
  const bytes = new TextEncoder().encode(payload)
  if (bytes.byteLength < GZIP_THRESHOLD_BYTES || typeof CompressionStream !== 'function') {
    return { body: payload, contentEncoding: null }
  }
  try {
    const compressed = new Blob([payload]).stream().pipeThrough(new CompressionStream('gzip'))
    return { body: await new Response(compressed).arrayBuffer(), contentEncoding: 'gzip' }
  } catch {
    return { body: payload, contentEncoding: null }
  }
}
