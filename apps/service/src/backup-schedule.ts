import {
  createBackup,
  listBackups,
  pruneBackups,
  type BackupManifest,
  type BackupOptions,
} from './backup'

type TimerHandle = ReturnType<typeof setTimeout>

export interface BackupSchedulerOptions {
  options: BackupOptions
  intervalHours: number
  retention: number
  /** Delay before the first due check after start; defaults to 0. */
  startupDelayMs?: number
  /** Delay before retrying after an error or while writes are blocked. */
  retryDelayMs?: number
  /** Skip a run while a restore, pending restart or manual backup is active. */
  canRun?: () => boolean
  onCreated?: (manifest: BackupManifest, pruned: string[]) => void
  onError?: (error: unknown) => void
  now?: () => number
  /** Test hooks for deterministic timers. */
  setTimer?: (callback: () => void, delayMs: number) => TimerHandle
  clearTimer?: (timer: TimerHandle) => void
}

const MAX_CHECK_INTERVAL_MS = 60 * 60 * 1000
const DEFAULT_RETRY_DELAY_MS = 5 * 60 * 1000

/**
 * In-process scheduled backups. The service checks whether the newest backup
 * is older than the configured interval, creates one archive (including the
 * SQLite snapshot) and applies retention. State lives in the backups directory,
 * so restarts do not lose the schedule or create duplicate archives.
 */
export class BackupScheduler {
  private timer: TimerHandle | null = null
  private stopped = false
  private running = false
  private active: Promise<BackupManifest | null> | null = null
  private nextRunAt: string | null = null
  private readonly now: () => number

  constructor(private readonly config: BackupSchedulerOptions) {
    this.now = config.now ?? Date.now
  }

  getNextRunAt() {
    return this.nextRunAt
  }

  start(delayMs = this.config.startupDelayMs ?? 0) {
    if (this.stopped) return
    this.schedule(delayMs)
  }

  async stop() {
    this.stopped = true
    if (this.timer) {
      this.clearTimer(this.timer)
      this.timer = null
    }
    this.nextRunAt = null
    await this.active?.catch(() => undefined)
  }

  /** Run one due check immediately; returns a new manifest when one was made. */
  async runCheck(): Promise<BackupManifest | null> {
    if (this.stopped || this.running) return null
    if (this.config.canRun && !this.config.canRun()) {
      this.schedule(this.config.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS)
      return null
    }
    this.running = true
    const task = this.performCheck()
    this.active = task
    try {
      return await task
    } finally {
      this.running = false
      if (this.active === task) this.active = null
    }
  }

  private async performCheck(): Promise<BackupManifest | null> {
    const intervalMs = this.config.intervalHours * 60 * 60 * 1000
    const now = this.now()
    const backups = await listBackups(this.config.options.backupsDir)
    const latest = backups[0]
    const latestAt = latest ? Date.parse(latest.createdAt) : Number.NaN
    if (latest && Number.isFinite(latestAt) && now - latestAt < intervalMs) {
      this.schedule(Math.min(intervalMs - (now - latestAt), MAX_CHECK_INTERVAL_MS))
      return null
    }
    let manifest: BackupManifest
    try {
      manifest = await createBackup({ ...this.config.options, trigger: 'scheduled' })
    } catch (error) {
      this.config.onError?.(error)
      this.schedule(this.config.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS)
      return null
    }
    let pruned: string[] = []
    try {
      pruned = await pruneBackups(this.config.options.backupsDir, this.config.retention)
    } catch (error) {
      this.config.onError?.(error)
    }
    this.config.onCreated?.(manifest, pruned)
    this.schedule(intervalMs)
    return manifest
  }

  private schedule(delayMs: number) {
    if (this.stopped) return
    if (this.timer) this.clearTimer(this.timer)
    const delay = Math.max(0, Math.floor(delayMs))
    this.nextRunAt = new Date(this.now() + delay).toISOString()
    const callback = () => {
      this.timer = null
      void this.runCheck()
    }
    const timer = this.config.setTimer
      ? this.config.setTimer(callback, delay)
      : setTimeout(callback, delay)
    ;(timer as { unref?: () => void }).unref?.()
    this.timer = timer
  }

  private clearTimer(timer: TimerHandle) {
    if (this.config.clearTimer) {
      this.config.clearTimer(timer)
      return
    }
    clearTimeout(timer)
  }
}
