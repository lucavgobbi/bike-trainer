import { IDBFactory, IDBKeyRange as FakeKeyRange } from 'fake-indexeddb'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { RideMeta, RideSample } from '../record/types'
import type { Workout } from '../workout/types'
import { DB_NAME, openAppDb } from './idb'
import { RideLibrary, SAMPLE_CHUNK } from './rideLibrary'
import { RouteLibrary } from './routeLibrary'
import { WorkoutLibrary } from './workoutLibrary'

const meta = (id: string, startT: number, status: RideMeta['status'] = 'finished'): RideMeta => ({
  id,
  name: `Ride ${id}`,
  mode: 'route',
  startT,
  status,
  laps: [{ startIndex: 0, startT, label: 'Ride' }],
  events: [{ t: startT, kind: 'start' }],
  endT: status === 'finished' ? startT + 1000 : null,
})

const samples = (from: number, count: number): RideSample[] =>
  Array.from({ length: count }, (_, i) => ({
    t: 1000 * (from + i),
    elapsedS: from + i,
    powerW: from + i,
    cadenceRpm: null,
    hrBpm: null,
    speedMs: 5,
    distanceM: from + i,
    eleM: null,
    lat: null,
    lon: null,
  }))

function lib(factory = new IDBFactory()) {
  return { factory, library: new RideLibrary(() => openAppDb(factory)) }
}

describe('RideLibrary', () => {
  beforeAll(() => {
    vi.stubGlobal('IDBKeyRange', FakeKeyRange)
  })
  afterAll(() => {
    vi.unstubAllGlobals()
  })

  it('appends samples across chunk boundaries and loads them in order', async () => {
    const { library } = lib()
    await library.saveMeta(meta('a', 1))
    await library.appendSamples('a', 0, samples(0, 25))
    await library.appendSamples('a', 25, samples(25, 50))
    await library.appendSamples('a', 75, samples(75, 7))
    const loaded = await library.load('a')
    expect(loaded?.samples).toHaveLength(82)
    expect(loaded?.samples.map((s) => s.elapsedS)).toEqual(Array.from({ length: 82 }, (_, i) => i))
    expect(SAMPLE_CHUNK).toBe(60)
  })

  it('overwrites a re-sent partial chunk instead of duplicating samples', async () => {
    const { library } = lib()
    await library.saveMeta(meta('a', 1))
    await library.appendSamples('a', 0, samples(0, 10))
    await library.appendSamples('a', 10, samples(10, 5))
    await library.appendSamples('a', 10, samples(10, 5))
    expect((await library.load('a'))?.samples).toHaveLength(15)
  })

  it('returns null for an unknown ride and keeps rides separate', async () => {
    const { library } = lib()
    await library.saveMeta(meta('a', 1))
    await library.saveMeta(meta('b', 2))
    await library.appendSamples('a', 0, samples(0, 70))
    await library.appendSamples('b', 0, samples(0, 3))
    expect(await library.load('nope')).toBeNull()
    expect((await library.load('a'))?.samples).toHaveLength(70)
    expect((await library.load('b'))?.samples).toHaveLength(3)
  })

  it('lists newest first and overwrites meta on save', async () => {
    const { library } = lib()
    await library.saveMeta(meta('old', 100))
    await library.saveMeta(meta('new', 200))
    expect((await library.list()).map((m) => m.id)).toEqual(['new', 'old'])
    await library.saveMeta({ ...meta('old', 100), name: 'Renamed' })
    expect((await library.list()).find((m) => m.id === 'old')?.name).toBe('Renamed')
  })

  it('lists only recording rides as unfinished', async () => {
    const { library } = lib()
    await library.saveMeta(meta('done', 1, 'finished'))
    await library.saveMeta(meta('open', 2, 'recording'))
    expect((await library.unfinished()).map((m) => m.id)).toEqual(['open'])
  })

  it('deletes the meta and all chunks of a ride only', async () => {
    const { factory, library } = lib()
    await library.saveMeta(meta('a', 1))
    await library.saveMeta(meta('b', 2))
    await library.appendSamples('a', 0, samples(0, 130))
    await library.appendSamples('b', 0, samples(0, 5))
    await library.delete('a')
    expect(await library.load('a')).toBeNull()
    expect((await library.list()).map((m) => m.id)).toEqual(['b'])
    expect((await library.load('b'))?.samples).toHaveLength(5)
    const db = await openAppDb(factory)
    const keys = await new Promise<IDBValidKey[]>((resolve, reject) => {
      const req = db.transaction('rideSamples').objectStore('rideSamples').getAllKeys()
      req.addEventListener('success', () => resolve(req.result))
      req.addEventListener('error', () => reject(req.error))
    })
    db.close()
    expect(keys).toEqual([['b', 0]])
  })

  it('upgrades a v2 database keeping routes and workouts', async () => {
    const factory = new IDBFactory()
    const workout: Workout = { id: 'w1', name: 'W', blocks: [{ kind: 'steady', durationS: 60, targetPct: 80 }] }
    const v2 = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = factory.open(DB_NAME, 2)
      req.onupgradeneeded = () => {
        req.result.createObjectStore('routes', { keyPath: 'id' })
        req.result.createObjectStore('routePoints')
        req.result.createObjectStore('kv')
        req.result.createObjectStore('workouts', { keyPath: 'id' })
      }
      req.addEventListener('success', () => resolve(req.result))
      req.addEventListener('error', () => reject(req.error))
    })
    await new Promise<void>((resolve, reject) => {
      const tx = v2.transaction(['routes', 'routePoints', 'workouts'], 'readwrite')
      tx.objectStore('routes').put({ id: 'r1', name: 'Old', addedAt: 1, lengthM: 100, ascentM: 0 })
      tx.objectStore('routePoints').put([{ lat: 1, lon: 2, eleM: 3 }], 'r1')
      tx.objectStore('workouts').put(workout)
      tx.addEventListener('complete', () => resolve())
      tx.addEventListener('error', () => reject(tx.error))
    })
    v2.close()

    const open = () => openAppDb(factory)
    const db = await open()
    expect(db.version).toBe(3)
    expect(Array.from(db.objectStoreNames)).toEqual(expect.arrayContaining(['rides', 'rideSamples']))
    db.close()
    expect((await new RouteLibrary(open).list()).map((r) => r.id)).toEqual(['r1'])
    expect(await new WorkoutLibrary(open).get('w1')).toEqual(workout)
    const rides = new RideLibrary(open)
    await rides.saveMeta(meta('a', 1))
    expect((await rides.list()).length).toBe(1)
  })
})
