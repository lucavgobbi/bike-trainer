import { validateWorkout } from '../workout/timeline'
import type { Workout } from '../workout/types'
import { openAppDb, reqToPromise, StorageError, txDone } from './idb'

const QUOTA_MESSAGE = 'Not enough browser storage to save this workout'
const isQuota = (e: unknown) => e instanceof DOMException && e.name === 'QuotaExceededError'

/** User workouts, one whole record each. Built-ins live in code and are never stored. */
export class WorkoutLibrary {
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

  list(): Promise<Workout[]> {
    return this.withDb(async (db) => {
      const rows = await reqToPromise(db.transaction('workouts').objectStore('workouts').getAll() as IDBRequest<Workout[]>)
      return rows.toSorted((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
    })
  }

  get(id: string): Promise<Workout | null> {
    return this.withDb(async (db) => {
      const row = await reqToPromise(db.transaction('workouts').objectStore('workouts').get(id) as IDBRequest<Workout | undefined>)
      return row ?? null
    })
  }

  async save(w: Workout): Promise<void> {
    if (w.builtIn) throw new StorageError('Built-in workouts cannot be changed; duplicate it first')
    const problems = validateWorkout(w)
    if (problems.length > 0) throw new StorageError(`Invalid workout: ${problems[0]}`)
    return this.withDb(async (db) => {
      try {
        const tx = db.transaction('workouts', 'readwrite')
        const done = txDone(tx)
        tx.objectStore('workouts').put(w)
        await done
      } catch (e) {
        if (isQuota(e)) throw new StorageError(QUOTA_MESSAGE)
        throw e
      }
    })
  }

  delete(id: string): Promise<void> {
    return this.withDb(async (db) => {
      const tx = db.transaction('workouts', 'readwrite')
      const done = txDone(tx)
      tx.objectStore('workouts').delete(id)
      await done
    })
  }
}
