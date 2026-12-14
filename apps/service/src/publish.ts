import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { cp, mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'

export class PublishError extends Error {
  constructor(message: string, readonly statusCode = 400) {
    super(message)
    this.name = 'PublishError'
  }
}

export interface ReleaseInfo {
  id: string
  builtAt: string
  files: number
  bytes: number
}

export type PublishState = 'idle' | 'building' | 'scanning' | 'promoting' | 'failed'

export interface PublishStatus {
  state: PublishState
  current: ReleaseInfo | null
  previous: ReleaseInfo | null
  startedAt: string | null
  lastError: string | null
  logTail: string[]
}

interface ReleaseManifest {
  current: ReleaseInfo | null
  previous: ReleaseInfo | null
}

export interface PublishManagerOptions {
  /** Repository/application root containing apps/web and scripts. */
  repoRoot: string
  /** Public Markdown input for the build. */
  publicContentRoot: string
  /** Public, non-secret YAML settings consumed by the static build. */
  siteSettingsPath?: string | undefined
  /** Canonical public origin used for RSS/sitemap/canonical URLs. */
  publicOrigin: string
  /** The directory the running service serves; promoted atomically. */
  webOutputRoot: string
  now?: (() => number) | undefined
  buildTimeoutMs?: number | undefined
  maxOutputFiles?: number | undefined
  maxOutputBytes?: number | undefined
  /** Test hook: fill the staging directory instead of running next build. */
  buildRunner?: ((stagingDir: string, log: (line: string) => void) => Promise<void>) | undefined
}

const LOG_LIMIT = 200
const DEFAULT_TIMEOUT = 5 * 60 * 1000
const DEFAULT_MAX_FILES = 5_000
const DEFAULT_MAX_BYTES = 512 * 1024 * 1024

async function exists(target: string) {
  try {
    await stat(target)
    return true
  } catch {
    return false
  }
}

function killProcessTree(pid: number | undefined) {
  if (!pid) return
  if (process.platform === 'win32') {
    // Fixed arguments; the PID comes from our own spawned child.
    spawn('taskkill', ['/pid', String(pid), '/T', '/F'], { windowsHide: true }).on('error', () => undefined)
  } else {
    try {
      process.kill(pid, 'SIGKILL')
    } catch {
      // The process already exited.
    }
  }
}

export function publicBuildEnvironment(
  options: Pick<PublishManagerOptions, 'publicContentRoot' | 'siteSettingsPath' | 'publicOrigin'>,
): NodeJS.ProcessEnv {
  return {
    PATH: process.env.PATH ?? '',
    SYSTEMROOT: process.env.SYSTEMROOT ?? '',
    NODE_ENV: 'production',
    // Fixed, server-controlled build inputs only. No shell, no content strings.
    NORTHFRAME_PUBLIC_CONTENT_ROOT: options.publicContentRoot,
    NORTHFRAME_SITE_SETTINGS_PATH: options.siteSettingsPath
      ?? path.join(path.dirname(options.publicContentRoot), 'site.yaml'),
    NORTHFRAME_SITE_URL: options.publicOrigin,
  }
}

export class PublishManager {
  private state: PublishState = 'idle'
  private current: ReleaseInfo | null = null
  private previous: ReleaseInfo | null = null
  private startedAt: string | null = null
  private lastError: string | null = null
  private logTail: string[] = []
  private readonly manifestPath: string
  private readonly buildTimeoutMs: number
  private readonly maxOutputFiles: number
  private readonly maxOutputBytes: number

  constructor(private readonly options: PublishManagerOptions) {
    // The live output lives beside its staging/previous siblings so promotion
    // is a same-filesystem rename.
    this.manifestPath = path.join(path.dirname(options.webOutputRoot), 'release.json')
    this.buildTimeoutMs = options.buildTimeoutMs ?? DEFAULT_TIMEOUT
    this.maxOutputFiles = options.maxOutputFiles ?? DEFAULT_MAX_FILES
    this.maxOutputBytes = options.maxOutputBytes ?? DEFAULT_MAX_BYTES
  }

  async initialize() {
    try {
      const manifest = JSON.parse(await readFile(this.manifestPath, 'utf8')) as ReleaseManifest
      this.current = manifest.current ?? null
      this.previous = manifest.previous ?? null
    } catch {
      // No manifest yet: the first build starts from an empty release history.
    }
  }

  getStatus(): PublishStatus {
    return {
      state: this.state,
      current: this.current,
      previous: this.previous,
      startedAt: this.startedAt,
      lastError: this.lastError,
      logTail: [...this.logTail],
    }
  }

  private log(line: string) {
    this.logTail.push(...line.split('\n').map((value) => value.trimEnd()).filter(Boolean))
    if (this.logTail.length > LOG_LIMIT) this.logTail.splice(0, this.logTail.length - LOG_LIMIT)
  }

  private assertIdle() {
    if (this.state !== 'idle' && this.state !== 'failed') {
      throw new PublishError('A publish build is already running', 409)
    }
  }

  /** Start a build in the background; poll getStatus() for the result. */
  async build() {
    this.assertIdle()
    const sourceOutput = path.join(this.options.repoRoot, 'apps', 'web', 'out')
    if (path.resolve(this.options.webOutputRoot) === path.resolve(sourceOutput)) {
      throw new PublishError(
        'NORTHFRAME_WEB_OUTPUT_ROOT must be a dedicated release directory, not apps/web/out',
      )
    }
    this.state = 'building'
    this.startedAt = new Date(this.options.now?.() ?? Date.now()).toISOString()
    this.lastError = null
    this.logTail = []
    const id = randomUUID().replaceAll('-', '').slice(0, 12)
    const staging = path.join(path.dirname(this.options.webOutputRoot), `staging-${id}`)

    void (async () => {
      try {
        await mkdir(staging, { recursive: true })
        const runner = this.options.buildRunner ?? this.nextBuildRunner()
        await runner(staging, (line) => this.log(line))

        this.state = 'scanning'
        await this.scan(staging)
        const { files, bytes } = await this.measure(staging)
        if (files > this.maxOutputFiles || bytes > this.maxOutputBytes) {
          throw new PublishError('Build output exceeds the release size limits', 500)
        }

        this.state = 'promoting'
        const release: ReleaseInfo = {
          id,
          builtAt: new Date(this.options.now?.() ?? Date.now()).toISOString(),
          files,
          bytes,
        }
        await this.promote(staging, release)
        this.state = 'idle'
        this.log(`Release ${id} promoted with ${files} files.`)
      } catch (error) {
        this.state = 'failed'
        this.lastError = error instanceof Error ? error.message : 'Publish build failed'
        this.log(`FAILED: ${this.lastError}`)
        // The previous good release stays live; only staging is discarded.
        await rm(staging, { recursive: true, force: true }).catch(() => undefined)
      }
    })()

    return { started: true, id }
  }

  async rollback() {
    this.assertIdle()
    if (!this.previous) throw new PublishError('No previous release to roll back to')
    const live = this.options.webOutputRoot
    const previous = path.join(path.dirname(live), 'previous')
    if (!(await exists(previous))) throw new PublishError('No previous release to roll back to')

    const currentInfo = this.current
    const previousInfo = this.previous
    const holding = path.join(path.dirname(live), `rollback-${randomUUID().replaceAll('-', '').slice(0, 12)}`)
    try {
      if (await exists(live)) await rename(live, holding)
      await rename(previous, live)
      if (await exists(holding)) await rename(holding, previous)
    } catch (error) {
      // Best effort: never leave the site without its last good release.
      if (!(await exists(live)) && (await exists(holding))) await rename(holding, live).catch(() => undefined)
      throw new PublishError(error instanceof Error ? error.message : 'Rollback failed', 500)
    }
    this.current = previousInfo
    this.previous = currentInfo
    await this.writeManifest()
    this.log(`Rolled back to release ${previousInfo.id}.`)
    return this.getStatus()
  }

  private async promote(staging: string, release: ReleaseInfo) {
    const live = this.options.webOutputRoot
    const previous = path.join(path.dirname(live), 'previous')
    const hadLive = await exists(live)
    const oldCurrent = this.current

    try {
      if (await exists(previous)) await rm(previous, { recursive: true, force: true })
      if (hadLive) await rename(live, previous)
      await rename(staging, live)
    } catch (error) {
      if (!(await exists(live)) && (await exists(previous))) {
        await rename(previous, live).catch(() => undefined)
      }
      throw new PublishError(error instanceof Error ? error.message : 'Promotion failed', 500)
    }

    this.previous = hadLive ? oldCurrent : null
    this.current = release
    await this.writeManifest()
  }

  private async writeManifest() {
    const manifest: ReleaseManifest = { current: this.current, previous: this.previous }
    const target = this.manifestPath
    const temporary = `${target}.${randomUUID()}.tmp`
    await writeFile(temporary, JSON.stringify(manifest, null, 2), { mode: 0o644 })
    await rename(temporary, target)
  }

  private async scan(staging: string) {
    const scripts = path.join(this.options.repoRoot, 'scripts')
    for (const script of ['check-public-build.mjs', 'check-production-design-exclusion.mjs']) {
      await this.runStep([path.join(scripts, script), staging], this.options.repoRoot, {})
    }
  }

  private nextBuildRunner() {
    return async (staging: string, log: (line: string) => void) => {
      const webSource = path.join(this.options.repoRoot, 'apps', 'web')
      const output = path.join(webSource, 'out')
      const nextCli = path.join(this.options.repoRoot, 'node_modules', 'next', 'dist', 'bin', 'next')
      const env = publicBuildEnvironment(this.options)
      await this.runStep([nextCli, 'build'], webSource, env)
      await this.runStep([path.join(this.options.repoRoot, 'scripts', 'normalize-static-export.mjs'), output], webSource, env)
      await this.runStep([path.join(this.options.repoRoot, 'scripts', 'precompress-static.mjs'), output], webSource, env)
      if (!(await exists(path.join(output, 'index.html')))) {
        throw new PublishError('The static export did not produce index.html', 500)
      }
      await cp(output, staging, { recursive: true })
      log('Static export copied into the staging release directory.')
    }
  }

  private async runStep(args: string[], cwd: string, extraEnv: NodeJS.ProcessEnv) {
    await new Promise<void>((resolve, reject) => {
      const child = spawn(process.execPath, args, {
        cwd,
        env: { ...extraEnv },
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
      })
      const timer = setTimeout(() => {
        killProcessTree(child.pid)
        reject(new PublishError('Build step timed out', 500))
      }, this.buildTimeoutMs)
      child.stdout.on('data', (chunk: Buffer) => this.log(chunk.toString('utf8')))
      child.stderr.on('data', (chunk: Buffer) => this.log(chunk.toString('utf8')))
      child.on('error', (error) => {
        clearTimeout(timer)
        reject(error)
      })
      child.on('close', (code) => {
        clearTimeout(timer)
        if (code === 0) resolve()
        else reject(new PublishError(`Build step exited with code ${code ?? 'unknown'}`, 500))
      })
    })
  }

  private async measure(staging: string) {
    let files = 0
    let bytes = 0
    async function walk(directory: string) {
      for (const entry of await readdir(directory, { withFileTypes: true })) {
        const full = path.join(directory, entry.name)
        if (entry.isSymbolicLink()) throw new PublishError('Unexpected symlink in release output', 500)
        if (entry.isDirectory()) await walk(full)
        else if (entry.isFile()) {
          files += 1
          bytes += (await stat(full)).size
        }
      }
    }
    await walk(staging)
    return { files, bytes }
  }
}
