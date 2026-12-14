import { IDBFactory, IDBKeyRange as FakeKeyRange } from 'fake-indexeddb'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RideSnapshot } from '../ride/rideSession'
import { openAppDb, StorageError } from '../storage/idb'
import { RideLibrary } from '../storage/rideLibrary'
import { Autosaver } from './autosave'
import { Recorder } from './recorder'

const snap = (elapsedS: number): RideSnapshot => ({
  distanceM: elapsedS * 8,
  elapsedS,
  speedMs: 8,
  gradePct: 0,
  eleM: 100,
  lat: 1,
  lon: 2,
  finished: false,
  status: 'riding',
  endReason: null,
  powerW: 200,
  mode: 'route',
  trainerGradePct: null,
  hasTrainer: true,
  pausedBy: null,
})

/** One observation per second of riding, `seconds` of them. */
const ride = (rec: Recorder, from: number, to: number) => {
  for (let s = from; s <= to; s++) rec.observe({ nowMs: 1_000_000 + s * 1000, snapshot: snap(s), cadenceRpm: 90, hrBpm: 140 })
}

describe('Autosaver', () => {
  beforeAll(() => {
    vi.stubGlobal('IDBKeyRange', FakeKeyRange)
  })
  afterAll(() => {
    vi.unstubAllGlobals()
  })
  // Only the autosave interval is faked; fake-indexeddb needs the other timers.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  const setup = () => {
    const factory = new IDBFactory()
    const library = new RideLibrary(() => openAppDb(factory))
    const recorder = new Recorder({ id: 'r1', name: 'Test', mode: 'route', startT: 1_000_000 })
    return { library, recorder }
  }

  it('saves on the interval, and the stored ride equals the recorder', async () => {
    const { library, recorder } = setup()
    const saver = new Autosaver(library, recorder, { intervalMs: 10_000 })
    const save = vi.spyOn(library, 'saveMeta')
    saver.start()
    for (let block = 0; block < 3; block++) {
      ride(recorder, block * 10 + 1, block * 10 + 10)
      vi.advanceTimersByTime(10_000)
      // Saved by the timer alone, without an explicit flush.
      await vi.waitFor(async () => expect((await library.load('r1'))?.samples).toHaveLength(10 * (block + 1)))
    }
    expect(save.mock.calls.length).toBeGreaterThanOrEqual(3)
    recorder.finish(1_031_000)
    await saver.stop()
    const stored = await library.load('r1')
    expect(stored?.samples).toEqual(recorder.samples)
    expect(stored?.samples).toHaveLength(30)
    expect(stored?.meta.status).toBe('finished')
    expect(saver.error).toBeNull()
  })

  it('stores the meta as soon as it starts, before the first interval', async () => {
    const { library, recorder } = setup()
    const saver = new Autosaver(library, recorder, { intervalMs: 10_000 })
    saver.start()
    await vi.waitFor(async () => expect((await library.load('r1'))?.meta.status).toBe('recording'))
    expect((await library.unfinished()).map((m) => m.id)).toEqual(['r1'])
    await saver.stop()
  })

  it('keeps unsaved samples after a failure and stores them with the next write', async () => {
    const { library, recorder } = setup()
    const errors: (string | null)[] = []
    const saver = new Autosaver(library, recorder, { onError: (e) => errors.push(e) })
    const append = vi.spyOn(library, 'appendSamples').mockRejectedValueOnce(new StorageError('Not enough browser storage to save this ride'))
    ride(recorder, 1, 5)
    await saver.flush()
    expect(saver.error).toMatch(/storage/)
    expect(await library.load('r1')).toBeNull()

    ride(recorder, 6, 8)
    await saver.flush()
    expect(append).toHaveBeenCalledTimes(2)
    expect(saver.error).toBeNull()
    expect(errors).toEqual(['Not enough browser storage to save this ride', null])
    expect((await library.load('r1'))?.samples).toEqual(recorder.samples)
  })

  it('appends across flushes without duplicating or dropping samples', async () => {
    const { library, recorder } = setup()
    const saver = new Autosaver(library, recorder)
    ride(recorder, 1, 25)
    await saver.flush()
    ride(recorder, 26, 90)
    await saver.flush()
    await saver.flush()
    expect((await library.load('r1'))?.samples.map((s) => s.elapsedS)).toEqual(Array.from({ length: 90 }, (_, i) => i + 1))
  })
})
