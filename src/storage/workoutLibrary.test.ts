import { IDBFactory } from 'fake-indexeddb'
import { describe, expect, it } from 'vitest'
import { BUILT_IN_WORKOUTS } from '../workout/builtins'
import type { Workout } from '../workout/types'
import { DB_NAME, openAppDb, StorageError } from './idb'
import { RouteLibrary } from './routeLibrary'
import { WorkoutLibrary } from './workoutLibrary'

const W = (id: string, name: string): Workout => ({
  id,
  name,
  blocks: [
    { kind: 'steady', durationS: 600, targetPct: 75 },
    { kind: 'repeat', count: 2, steps: [{ kind: 'ramp', durationS: 60, fromPct: 50, toPct: 100 }] },
  ],
})

function lib(factory = new IDBFactory()) {
  return { factory, library: new WorkoutLibrary(() => openAppDb(factory)) }
}

describe('WorkoutLibrary', () => {
  it('saves, lists, gets, overwrites and deletes', async () => {
    const { library } = lib()
    await library.save(W('b', 'Beta'))
    await library.save(W('a', 'Alpha'))
    expect((await library.list()).map((w) => w.name)).toEqual(['Alpha', 'Beta'])
    expect(await library.get('a')).toEqual(W('a', 'Alpha'))
    await library.save(W('a', 'Alpha 2'))
    expect((await library.get('a'))?.name).toBe('Alpha 2')
    await library.delete('a')
    expect(await library.get('a')).toBeNull()
    expect((await library.list()).map((w) => w.id)).toEqual(['b'])
  })

  it('persists across library instances', async () => {
    const { factory, library } = lib()
    await library.save(W('a', 'A'))
    expect((await new WorkoutLibrary(() => openAppDb(factory)).list()).map((w) => w.id)).toEqual(['a'])
  })

  it('refuses built-in and invalid workouts', async () => {
    const { library } = lib()
    await expect(library.save(BUILT_IN_WORKOUTS[0])).rejects.toBeInstanceOf(StorageError)
    await expect(library.save({ ...W('x', 'X'), blocks: [] })).rejects.toThrow(/Invalid workout/)
    await expect(library.save({ ...W('x', 'X'), blocks: [{ kind: 'steady', durationS: 0, targetPct: 50 }] })).rejects.toBeInstanceOf(StorageError)
    expect(await library.list()).toEqual([])
  })

  it('upgrades a v1 database and keeps its routes', async () => {
    const factory = new IDBFactory()
    // Build a version-1 database by hand, with one stored route.
    const v1 = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = factory.open(DB_NAME, 1)
      req.onupgradeneeded = () => {
        req.result.createObjectStore('routes', { keyPath: 'id' })
        req.result.createObjectStore('routePoints')
        req.result.createObjectStore('kv')
      }
      req.addEventListener('success', () => resolve(req.result))
      req.addEventListener('error', () => reject(req.error))
    })
    await new Promise<void>((resolve, reject) => {
      const tx = v1.transaction(['routes', 'routePoints'], 'readwrite')
      tx.objectStore('routes').put({ id: 'r1', name: 'Old', addedAt: 1, lengthM: 100, ascentM: 0 })
      tx.objectStore('routePoints').put([{ lat: 1, lon: 2, eleM: 3 }], 'r1')
      tx.addEventListener('complete', () => resolve())
      tx.addEventListener('error', () => reject(tx.error))
    })
    v1.close()

    const open = () => openAppDb(factory)
    const db = await open()
    expect(db.version).toBe(2)
    expect(Array.from(db.objectStoreNames)).toContain('workouts')
    db.close()
    expect((await new RouteLibrary(open).list()).map((r) => r.id)).toEqual(['r1'])
    expect(await new RouteLibrary(open).getPoints('r1')).toEqual([{ lat: 1, lon: 2, eleM: 3 }])
    const workouts = new WorkoutLibrary(open)
    await workouts.save(W('a', 'A'))
    expect((await workouts.list()).length).toBe(1)
  })
})
