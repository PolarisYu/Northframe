import { isIP } from 'node:net'
import path from 'node:path'
import { z } from 'zod'

const port = z.coerce.number().int().min(1).max(65535)
const trustProxy = z.string().default('false').transform((value, context) => {
  if (value === 'false') return false
  const addresses = value.split(',').map((address) => address.trim()).filter(Boolean)
  if (addresses.length > 0 && addresses.every((address) => isIP(address) !== 0)) return addresses
  context.addIssue({ code: 'custom', message: 'Use false or comma-separated exact proxy IP addresses' })
  return z.NEVER
})

const environmentSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  NORTHFRAME_SERVICE_HOST: z.string().min(1).default('127.0.0.1'),
  NORTHFRAME_SERVICE_PORT: port.default(4100),
  NORTHFRAME_PUBLIC_CONTENT_ROOT: z.string().optional(),
  NORTHFRAME_STORAGE_ROOT: z.string().optional(),
  NORTHFRAME_WEB_OUTPUT_ROOT: z.string().optional(),
  NORTHFRAME_PUBLIC_ORIGIN: z.url().default('http://localhost:3000'),
  NORTHFRAME_ALLOWED_ORIGINS: z.string().optional(),
  NORTHFRAME_ALLOWED_HOSTS: z.string().optional(),
  NORTHFRAME_TRUST_PROXY: trustProxy,
})

function absoluteFromWorkspace(value: string | undefined, fallback: string) {
  return path.resolve(value ?? path.join(process.cwd(), fallback))
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env) {
  const parsed = environmentSchema.parse(env)
  const production = parsed.NODE_ENV === 'production'
  const publicOrigin = new URL(parsed.NORTHFRAME_PUBLIC_ORIGIN)
  if (production && publicOrigin.protocol !== 'https:') {
    throw new Error('NORTHFRAME_PUBLIC_ORIGIN must use HTTPS in production')
  }
  if (publicOrigin.username || publicOrigin.password || publicOrigin.search || publicOrigin.hash) {
    throw new Error('NORTHFRAME_PUBLIC_ORIGIN cannot contain credentials, query parameters, or fragments')
  }

  const defaultOrigins = production
    ? [publicOrigin.origin]
    : [
        publicOrigin.origin,
        'http://localhost:3000',
        'http://127.0.0.1:3000',
        'http://localhost:4100',
        'http://127.0.0.1:4100',
        'http://localhost:5173',
        'http://127.0.0.1:5173',
      ]

  const allowedOrigins = new Set(
    (parsed.NORTHFRAME_ALLOWED_ORIGINS?.split(',') ?? defaultOrigins)
      .map((value) => new URL(value.trim()).origin),
  )
  const allowedHosts = new Set(
    (parsed.NORTHFRAME_ALLOWED_HOSTS?.split(',') ?? [publicOrigin.hostname, 'localhost', '127.0.0.1', '::1'])
      .map((value) => value.trim().toLowerCase())
      .filter(Boolean),
  )

  const storageRoot = absoluteFromWorkspace(parsed.NORTHFRAME_STORAGE_ROOT, path.join('..', '..', 'storage'))
  const webOutputRoot = absoluteFromWorkspace(parsed.NORTHFRAME_WEB_OUTPUT_ROOT, path.join('..', 'web', 'out'))
  const storageRelativeToWeb = path.relative(webOutputRoot, storageRoot)
  if (!storageRelativeToWeb.startsWith('..') && !path.isAbsolute(storageRelativeToWeb)) {
    throw new Error('NORTHFRAME_STORAGE_ROOT must be outside NORTHFRAME_WEB_OUTPUT_ROOT')
  }

  return {
    environment: parsed.NODE_ENV,
    production,
    host: parsed.NORTHFRAME_SERVICE_HOST,
    port: parsed.NORTHFRAME_SERVICE_PORT,
    trustProxy: parsed.NORTHFRAME_TRUST_PROXY,
    publicOrigin: publicOrigin.origin,
    allowedOrigins,
    allowedHosts,
    publicContentRoot: absoluteFromWorkspace(
      parsed.NORTHFRAME_PUBLIC_CONTENT_ROOT,
      path.join('..', '..', 'examples', 'content', 'public'),
    ),
    storageRoot,
    webOutputRoot,
  }
}

export type AppConfig = ReturnType<typeof loadConfig>
