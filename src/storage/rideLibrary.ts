import type { RideMeta, RideSample } from '../record/types'
import { reqToPromise, StorageError, txDone } from './idb'

export const SAMPLE_CHUNK = 60

const QUOTA_MESSAGE = 'Not enough browser storage to save this ride'
const isQuota = (e: unknown) => e instanceof DOMException && e.name === 'QuotaExceededError'

const chunkRange = (rideId: string) => IDBKeyRange.bound([rideId, 0], [rideId, Number.MAX_SAFE_INTEGER])

/** Rides: one meta record each, plus append-only chunks of samples keyed `[rideId, chunkIndex]`. */
export class RideLibrary {
  private readonly open: () => Promise<IDBDatabase>

  constructor(open: () => Promise<IDBDatabase>) {
    this.open = open
  }

  private async withDb<T>(fn: (db: IDBDatabase) => Promise<T>): Promise<T> {
    const db = await this.open()
    try {
      return await fn(db)
    } catch (e) {
      if (isQuota(e)) throw new StorageError(QUOTA_MESSAGE)
      throw e
    } finally {
      db.close()
    }
  }

  saveMeta(meta: RideMeta): Promise<void> {
    return this.withDb(async (db) => {
      const tx = db.transaction('rides', 'readwrite')
      const done = txDone(tx)
      tx.objectStore('rides').put(meta)
      await done
    })
  }

  /** Appends samples after `already` stored samples (fills the last partial chunk, then new chunks). */
  appendSamples(rideId: string, already: number, samples: RideSample[]): Promise<void> {
    if (samples.length === 0) return Promise.resolve()
    return this.withDb(async (db) => {
      const tx = db.transaction('rideSamples', 'readwrite')
      const done = txDone(tx)
      const store = tx.objectStore('rideSamples')
      let index = Math.floor(already / SAMPLE_CHUNK)
      const kept = already % SAMPLE_CHUNK
      let pending = samples
      if (kept > 0) {
        const existing = (await reqToPromise(store.get([rideId, index]) as IDBRequest<RideSample[] | undefined>)) ?? []
        pending = [...existing.slice(0, kept), ...samples]
      }
      for (let i = 0; i < pending.length; i += SAMPLE_CHUNK) store.put(pending.slice(i, i + SAMPLE_CHUNK), [rideId, index++])
      await done
    })
  }

  list(): Promise<RideMeta[]> {
    return this.withDb(async (db) => {
      const rows = await reqToPromise(db.transaction('rides').objectStore('rides').getAll() as IDBRequest<RideMeta[]>)
      return rows.toSorted((a, b) => b.startT - a.startT || a.id.localeCompare(b.id))
    })
  }

  load(rideId: string): Promise<{ meta: RideMeta; samples: RideSample[] } | null> {
    return this.withDb(async (db) => {
      const tx = db.transaction(['rides', 'rideSamples'])
      const meta = await reqToPromise(tx.objectStore('rides').get(rideId) as IDBRequest<RideMeta | undefined>)
      if (!meta) return null
      const chunks = await reqToPromise(tx.objectStore('rideSamples').getAll(chunkRange(rideId)) as IDBRequest<RideSample[][]>)
      return { meta, samples: chunks.flat() }
    })
  }

  async unfinished(): Promise<RideMeta[]> {
    return (await this.list()).filter((m) => m.status === 'recording')
  }

  delete(rideId: string): Promise<void> {
    return this.withDb(async (db) => {
      const tx = db.transaction(['rides', 'rideSamples'], 'readwrite')
      const done = txDone(tx)
      tx.objectStore('rides').delete(rideId)
      tx.objectStore('rideSamples').delete(chunkRange(rideId))
      await done
    })
  }
}
