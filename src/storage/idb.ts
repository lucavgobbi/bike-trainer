export class StorageError extends Error {}

export const DB_NAME = 'bike-trainer'

/** One entry per schema version (index 0 → version 1). M4 appends a step after `workouts` that adds a `rides` store. */
const MIGRATIONS: ((db: IDBDatabase) => void)[] = [
  (db) => {
    db.createObjectStore('routes', { keyPath: 'id' })
    db.createObjectStore('routePoints') // key = route id
    db.createObjectStore('kv')
  },
  (db) => {
    db.createObjectStore('workouts', { keyPath: 'id' })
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
    req.onupgradeneeded = (ev) => {
      for (let v = ev.oldVersion; v < MIGRATIONS.length; v++) MIGRATIONS[v](req.result)
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(new StorageError('Browser storage is unavailable'))
    req.onblocked = () => reject(new StorageError('Browser storage is blocked by another tab'))
  })
}

export function reqToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

export function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error ?? new DOMException('Transaction aborted', 'AbortError'))
  })
}
