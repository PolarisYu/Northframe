const DATABASE_NAME = 'northframe-editor-lab'
const DATABASE_VERSION = 1
const STORE_NAME = 'recovery'
const RECOVERY_ID = 'markdown'

export interface RecoveryRecord {
  id: typeof RECOVERY_ID
  schemaVersion: 1
  content: string
  updatedAt: number
  /** Server draft association, when the local document came from a draft. */
  slug?: string | null
  baseDigest?: string | null
}

let databasePromise: Promise<IDBDatabase> | null = null
let writeQueue: Promise<void> = Promise.resolve()

export function isRecoveryRecord(value: unknown): value is RecoveryRecord {
  if (!value || typeof value !== 'object') return false
  const record = value as Record<string, unknown>
  return (
    record.id === RECOVERY_ID &&
    record.schemaVersion === 1 &&
    typeof record.content === 'string' &&
    typeof record.updatedAt === 'number' &&
    Number.isFinite(record.updatedAt) &&
    record.updatedAt > 0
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
  content: string,
  updatedAt = Date.now(),
  association?: { slug: string | null; baseDigest: string | null },
): Promise<void> {
  const record: RecoveryRecord = {
    id: RECOVERY_ID,
    schemaVersion: 1,
    content,
    updatedAt,
    slug: association?.slug ?? null,
    baseDigest: association?.baseDigest ?? null,
  }

  return enqueueWrite(async () => {
    const database = await openDatabase()
    await runTransaction(database, 'readwrite', (store) => {
      store.put(record)
    })
  })
}

export async function loadRecovery(): Promise<RecoveryRecord | null> {
  await writeQueue
  const database = await openDatabase()

  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, 'readonly')
    const request = transaction.objectStore(STORE_NAME).get(RECOVERY_ID)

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
