const DATABASE_NAME = 'northframe-editor-recovery'
const DATABASE_VERSION = 1
const STORE_NAME = 'recovery'
const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{0,79}$/

export type RecoveryKind = 'post' | 'draft'

/** The article editor document a local recovery record belongs to. */
export interface RecoveryTarget {
  kind: RecoveryKind
  slug: string
}

export interface RecoveryRecord {
  /** `${kind}:${slug}` */
  id: string
  schemaVersion: 2
  content: string
  updatedAt: number
  kind: RecoveryKind
  slug: string
  baseDigest: string | null
}

let databasePromise: Promise<IDBDatabase> | null = null
let writeQueue: Promise<void> = Promise.resolve()

export function recoveryId(target: RecoveryTarget) {
  return `${target.kind}:${target.slug}`
}

export function isRecoveryRecord(value: unknown): value is RecoveryRecord {
  if (!value || typeof value !== 'object') return false
  const record = value as Record<string, unknown>
  if (record.kind !== 'post' && record.kind !== 'draft') return false
  if (typeof record.slug !== 'string' || !SLUG_PATTERN.test(record.slug)) return false
  return (
    record.id === recoveryId({ kind: record.kind, slug: record.slug }) &&
    record.schemaVersion === 2 &&
    typeof record.content === 'string' &&
    typeof record.updatedAt === 'number' &&
    Number.isFinite(record.updatedAt) &&
    record.updatedAt > 0 &&
    (record.baseDigest === null || typeof record.baseDigest === 'string')
  )
}

function openDatabase(): Promise<IDBDatabase> {
  if (databasePromise) return databasePromise
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB is unavailable in this browser'))
  }

  databasePromise = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION)
    let settled = false

    request.onupgradeneeded = () => {
      const database = request.result
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME, { keyPath: 'id' })
      }
    }

    request.onsuccess = () => {
      if (settled) {
        request.result.close()
        return
      }
      settled = true
      const database = request.result
      database.onversionchange = () => {
        database.close()
        databasePromise = null
      }
      resolve(database)
    }

    request.onerror = () => {
      settled = true
      reject(request.error ?? new Error('Could not open local recovery storage'))
    }

    request.onblocked = () => {
      settled = true
      reject(new Error('Local recovery storage is blocked by another connection'))
    }
  }).catch((error: unknown) => {
    databasePromise = null
    throw error
  })

  return databasePromise
}

function runTransaction(
  database: IDBDatabase,
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, mode)
    operation(transaction.objectStore(STORE_NAME))
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(transaction.error ?? new Error('Recovery transaction aborted'))
    transaction.onerror = () => reject(transaction.error ?? new Error('Recovery transaction failed'))
  })
}

function enqueueWrite(operation: () => Promise<void>): Promise<void> {
  const result = writeQueue.then(operation)
  writeQueue = result.catch(() => undefined)
  return result
}

export function saveRecovery(
  target: RecoveryTarget,
  content: string,
  updatedAt = Date.now(),
  baseDigest: string | null = null,
): Promise<void> {
  const record: RecoveryRecord = {
    id: recoveryId(target),
    schemaVersion: 2,
    content,
    updatedAt,
    kind: target.kind,
    slug: target.slug,
    baseDigest,
  }

  return enqueueWrite(async () => {
    const database = await openDatabase()
    await runTransaction(database, 'readwrite', (store) => {
      store.put(record)
    })
  })
}

export async function loadRecovery(target: RecoveryTarget): Promise<RecoveryRecord | null> {
  await writeQueue
  const database = await openDatabase()

  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, 'readonly')
    const request = transaction.objectStore(STORE_NAME).get(recoveryId(target))

    request.onsuccess = () => {
      const value: unknown = request.result
      if (value === undefined || value === null) {
        resolve(null)
        return
      }
      if (!isRecoveryRecord(value)) {
        reject(new Error('The local recovery record has an unsupported format'))
        return
      }
      resolve(value)
    }
    request.onerror = () => reject(request.error ?? new Error('Could not read local recovery'))
  })
}

export function clearRecovery(target: RecoveryTarget): Promise<void> {
  return enqueueWrite(async () => {
    const database = await openDatabase()
    await runTransaction(database, 'readwrite', (store) => {
      store.delete(recoveryId(target))
    })
  })
}
