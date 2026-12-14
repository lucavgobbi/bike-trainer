export class StorageError extends Error {}

export const DB_NAME = 'bike-trainer'

/** One entry per schema version (index 0 → version 1). Version 3 adds `rides` and chunked `rideSamples`. */
const MIGRATIONS: ((db: IDBDatabase) => void)[] = [
  (db) => {
    db.createObjectStore('routes', { keyPath: 'id' })
    db.createObjectStore('routePoints') // key = route id
    db.createObjectStore('kv')
  },
  (db) => {
    db.createObjectStore('workouts', { keyPath: 'id' })
  },
  (db) => {
    db.createObjectStore('rides', { keyPath: 'id' })
    db.createObjectStore('rideSamples') // key = [rideId, chunkIndex]
  },
]

export function openAppDb(factory: IDBFactory | undefined = globalThis.indexedDB): Promise<IDBDatabase> {
  if (!factory) return Promise.reject(new StorageError('Browser storage is unavailable'))
  return new Promise((resolve, reject) => {
    let req: IDBOpenDBRequest
    try {
      req = factory.open(DB_NAME, MIGRATIONS.length)
    } catch {
      reject(new StorageError('Browser storage is unavailable'))
      return
    }
    req.addEventListener('upgradeneeded', (ev) => {
      for (let v = (ev as IDBVersionChangeEvent).oldVersion; v < MIGRATIONS.length; v++) MIGRATIONS[v](req.result)
    })
    req.addEventListener('success', () => resolve(req.result))
    req.addEventListener('error', () => reject(new StorageError('Browser storage is unavailable')))
    req.addEventListener('blocked', () => reject(new StorageError('Browser storage is blocked by another tab')))
  })
}

export function reqToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.addEventListener('success', () => resolve(req.result))
    req.addEventListener('error', () => reject(req.error))
  })
}

export function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.addEventListener('complete', () => resolve())
    tx.addEventListener('error', () => reject(tx.error))
    tx.addEventListener('abort', () => reject(tx.error ?? new DOMException('Transaction aborted', 'AbortError')))
  })
}
