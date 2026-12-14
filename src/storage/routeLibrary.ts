import type { GpxPoint } from '../route/types'
import { openAppDb, reqToPromise, StorageError, txDone } from './idb'

export interface RouteSummary {
  id: string
  name: string
  addedAt: number
  lengthM: number
  ascentM: number
}

const QUOTA_MESSAGE = 'Not enough browser storage to save this route'
const isQuota = (e: unknown) => e instanceof DOMException && e.name === 'QuotaExceededError'

let lastAddedAt = 0

/** Routes live in two stores: small summaries (listed often) and raw points (loaded on demand). */
export class RouteLibrary {
  private readonly open: () => Promise<IDBDatabase>

  constructor(open: () => Promise<IDBDatabase> = () => openAppDb()) {
    this.open = open
  }

  private async withDb<T>(fn: (db: IDBDatabase) => Promise<T>): Promise<T> {
    const db = await this.open()
    try {
      return await fn(db)
    } finally {
      db.close()
    }
  }

  add(
    name: string,
    points: GpxPoint[],
    summary: { lengthM: number; ascentM: number },
  ): Promise<RouteSummary> {
    return this.withDb(async (db) => {
      // Strictly increasing so "newest first" holds even within one millisecond.
      lastAddedAt = Math.max(Date.now(), lastAddedAt + 1)
      const row: RouteSummary = {
        id: crypto.randomUUID(),
        name,
        addedAt: lastAddedAt,
        lengthM: summary.lengthM,
        ascentM: summary.ascentM,
      }
      try {
        const tx = db.transaction(['routes', 'routePoints'], 'readwrite')
        const done = txDone(tx)
        tx.objectStore('routes').put(row)
        tx.objectStore('routePoints').put(points, row.id)
        await done
      } catch (e) {
        if (isQuota(e)) throw new StorageError(QUOTA_MESSAGE)
        throw e
      }
      return row
    })
  }

  list(): Promise<RouteSummary[]> {
    return this.withDb(async (db) => {
      const rows = await reqToPromise(db.transaction('routes').objectStore('routes').getAll() as IDBRequest<RouteSummary[]>)
      return rows.toSorted((a, b) => b.addedAt - a.addedAt)
    })
  }

  getPoints(id: string): Promise<GpxPoint[] | null> {
    return this.withDb(async (db) => {
      const pts = await reqToPromise(db.transaction('routePoints').objectStore('routePoints').get(id) as IDBRequest<GpxPoint[] | undefined>)
      return pts ?? null
    })
  }

  delete(id: string): Promise<void> {
    return this.withDb(async (db) => {
      const tx = db.transaction(['routes', 'routePoints'], 'readwrite')
      const done = txDone(tx)
      tx.objectStore('routes').delete(id)
      tx.objectStore('routePoints').delete(id)
      await done
    })
  }
}
