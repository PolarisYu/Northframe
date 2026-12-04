import { existsSync } from 'node:fs'
import path from 'node:path'
import { buildApp } from './app'
import { loadConfig } from './config'

const environmentFile = path.resolve(import.meta.dirname, '..', '..', '..', '.env')
if (existsSync(environmentFile)) process.loadEnvFile(environmentFile)

const config = loadConfig()
const app = await buildApp()

try {
  await app.listen({ host: config.host, port: config.port })
  app.log.info({ host: config.host, port: config.port }, 'Northframe service listening')
} catch (error) {
  app.log.error({ err: error }, 'Unable to start Northframe service')
  process.exitCode = 1
  await app.close()
}

async function shutdown(signal: string) {
  app.log.info({ signal }, 'Stopping Northframe service')
  await app.close()
  process.exit(0)
}

process.once('SIGINT', () => { void shutdown('SIGINT') })
process.once('SIGTERM', () => { void shutdown('SIGTERM') })
