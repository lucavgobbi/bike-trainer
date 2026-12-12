import { IDBFactory } from 'fake-indexeddb'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { GpxPoint } from '../route/types'
import { openAppDb, StorageError } from './idb'
import { wrapDb } from './idb.test-util'
import { RouteLibrary } from './routeLibrary'

afterEach(() => vi.unstubAllGlobals())

const PTS: GpxPoint[] = [
  { lat: 1, lon: 2, eleM: 3 },
  { lat: 1.001, lon: 2, eleM: null },
]
const SUM = { lengthM: 111, ascentM: 5 }

function lib(factory = new IDBFactory()) {
  return { factory, library: new RouteLibrary(() => openAppDb(factory)) }
}

describe('RouteLibrary', () => {
  it('adds, lists newest first, loads points and deletes', async () => {
    const { library } = lib()
    const a = await library.add('A', PTS, SUM)
    const b = await library.add('B', [PTS[0]], SUM)
    const list = await library.list()
    expect(list.map((r) => r.name)).toEqual(['B', 'A'])
    expect(list[0]).not.toHaveProperty('points')
    expect(await library.getPoints(a.id)).toEqual(PTS)
    await library.delete(b.id)
    expect(await library.getPoints(b.id)).toBeNull()
    expect((await library.list()).map((r) => r.id)).toEqual([a.id])
    await library.delete(a.id)
    expect(await library.list()).toEqual([])
  })

  it('persists across library instances', async () => {
    const { factory, library } = lib()
    await library.add('A', PTS, SUM)
    const again = new RouteLibrary(() => openAppDb(factory))
    expect((await again.list()).map((r) => r.name)).toEqual(['A'])
  })

  it('reports missing storage', async () => {
    vi.stubGlobal('indexedDB', undefined)
    await expect(openAppDb()).rejects.toBeInstanceOf(StorageError)
    await expect(openAppDb()).rejects.toThrow(/unavailable/)
    await expect(new RouteLibrary().list()).rejects.toThrow(/unavailable/)
  })

  it('maps a quota error and stores nothing', async () => {
    const factory = new IDBFactory()
    const failing = new RouteLibrary(async () => {
      const db = await openAppDb(factory)
      return new Proxy(db, {
        get(t, p) {
          if (p === 'transaction') {
            return () => {
              throw new DOMException('x', 'QuotaExceededError')
            }
          }
          const v = Reflect.get(t, p, t)
          return typeof v === 'function' ? v.bind(t) : v
        },
      })
    })
    await expect(failing.add('A', PTS, SUM)).rejects.toThrow(/Not enough browser storage/)
    expect(await new RouteLibrary(() => openAppDb(factory)).list()).toEqual([])
  })

  it('wrapDb passes through', async () => {
    const factory = new IDBFactory()
    const modes: unknown[] = []
    const l = new RouteLibrary(async () => wrapDb(await openAppDb(factory), (m) => modes.push(m)))
    await l.add('A', PTS, SUM)
    expect(modes).toEqual(['readwrite'])
  })
})
