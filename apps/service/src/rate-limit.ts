interface Entry {
  expiresAt: number
  count: number
  lastUsed: number
  pinned: boolean
}

export interface ConsumeOptions {
  /**
   * Pinned buckets (for example a global login budget) must never be evicted
   * by attacker-chosen IP/account keys, otherwise filling the table resets the
   * global brute-force counter.
   */
  pinned?: boolean
}

/**
 * Bounded in-memory rate-limit table with LRU eviction.
 *
 * A full table must not fail closed for unrelated keys: an attacker rotating
 * source addresses or request keys could otherwise deny login/comments to
 * everyone. Pinned buckets are retained preferentially so critical global
 * budgets stay enforced even under table pressure.
 */
export class BoundedRateLimiter {
  private readonly entries = new Map<string, Entry>()
  private operations = 0
  private sequence = 0

  constructor(
    private readonly maximumEntries = 10_000,
    private readonly now: () => number = Date.now,
  ) {}

  consume(key: string, limit: number, windowMs: number, options: ConsumeOptions = {}) {
    this.evictExpired()
    const now = this.now()
    const existing = this.entries.get(key)
    if (existing && existing.expiresAt > now) {
      existing.lastUsed = ++this.sequence
      if (options.pinned) existing.pinned = true
      if (existing.count >= limit) {
        return {
          allowed: false,
          retryAfterSeconds: Math.max(1, Math.ceil((existing.expiresAt - now) / 1000)),
        }
      }
      existing.count += 1
      return { allowed: true, retryAfterSeconds: 0 }
    }
    if (existing) this.entries.delete(key)

    if (this.entries.size >= this.maximumEntries) {
      this.evictExpired(true)
      while (this.entries.size >= this.maximumEntries) {
        if (!this.evictLeastRecentlyUsed(true)) {
          return { allowed: false, retryAfterSeconds: 60 }
        }
      }
    }
    this.entries.set(key, {
      count: 1,
      expiresAt: now + windowMs,
      lastUsed: ++this.sequence,
      pinned: options.pinned === true,
    })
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

  private evictLeastRecentlyUsed(protectPinned: boolean) {
    let victimKey: string | null = null
    let victim: Entry | null = null
    for (const [key, entry] of this.entries) {
      if (protectPinned && entry.pinned) continue
      if (
        victim === null
        || entry.lastUsed < victim.lastUsed
        || (entry.lastUsed === victim.lastUsed && entry.expiresAt < victim.expiresAt)
      ) {
        victimKey = key
        victim = entry
      }
    }
    if (victimKey === null) return false
    this.entries.delete(victimKey)
    return true
  }
}
