interface Entry {
  expiresAt: number
  count: number
}

export class BoundedRateLimiter {
  private readonly entries = new Map<string, Entry>()
  private operations = 0

  constructor(
    private readonly maximumEntries = 10_000,
    private readonly now: () => number = Date.now,
  ) {}

  consume(key: string, limit: number, windowMs: number) {
    this.evictExpired()
    const now = this.now()
    const existing = this.entries.get(key)
    if (!existing || existing.expiresAt <= now) {
      if (this.entries.size >= this.maximumEntries) {
        this.evictExpired(true)
        if (this.entries.size >= this.maximumEntries) {
          return { allowed: false, retryAfterSeconds: 60 }
        }
      }
      this.entries.set(key, { count: 1, expiresAt: now + windowMs })
      return { allowed: true, retryAfterSeconds: 0 }
    }

    if (existing.count >= limit) {
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil((existing.expiresAt - now) / 1000)),
      }
    }

    existing.count += 1
    return { allowed: true, retryAfterSeconds: 0 }
  }

  reset(...keys: string[]) {
    for (const key of keys) this.entries.delete(key)
  }

  private evictExpired(force = false) {
    const now = this.now()
    this.operations += 1
    if (!force && this.entries.size < this.maximumEntries && this.operations % 100 !== 0) return
    for (const [key, entry] of this.entries) {
      if (entry.expiresAt <= now) this.entries.delete(key)
    }
  }
}
