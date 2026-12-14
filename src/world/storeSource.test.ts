import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { IDLE_SNAPSHOT, useRideStore } from '../ride/rideStore'
import { useLiveStore } from '../state/liveStore'
import { STALE_AFTER_MS } from '../state/metrics'
import { createStoreSource } from './storeSource'

const reading = (cadence: number, at: number) =>
  ({ powerMeter: { reading: { cadence }, at } }) as unknown as ReturnType<typeof useLiveStore.getState>['latest']

beforeEach(() => {
  useRideStore.setState({ snapshot: IDLE_SNAPSHOT })
  useLiveStore.setState({ latest: {} })
})
afterEach(() => vi.restoreAllMocks())

describe('createStoreSource', () => {
  it('reads the ride snapshot', () => {
    const source = createStoreSource()
    expect(source.getSnapshot()).toBe(IDLE_SNAPSHOT)
    const next = { ...IDLE_SNAPSHOT, status: 'riding' as const, distanceM: 12 }
    useRideStore.setState({ snapshot: next })
    expect(source.getSnapshot()).toBe(next)
  })

  it('notifies only for snapshot changes and stops after unsubscribe', () => {
    const source = createStoreSource()
    const cb = vi.fn<() => void>()
    const off = source.subscribe(cb)
    useRideStore.setState({ snapshot: { ...IDLE_SNAPSHOT, distanceM: 1 } })
    expect(cb).toHaveBeenCalledTimes(1)
    useRideStore.setState({ route: null })
    expect(cb).toHaveBeenCalledTimes(1)
    off()
    useRideStore.setState({ snapshot: { ...IDLE_SNAPSHOT, distanceM: 2 } })
    expect(cb).toHaveBeenCalledTimes(1)
  })

  it('caches the cadence for 250 ms', () => {
    let t = 10_000
    const source = createStoreSource(() => t)
    expect(source.getCadenceRpm()).toBeNull()
    t += 300
    useLiveStore.setState({ latest: reading(88, t) })
    expect(source.getCadenceRpm()).toBe(88)
    useLiveStore.setState({ latest: reading(95, t) })
    t += 100
    expect(source.getCadenceRpm()).toBe(88)
    t += 150
    expect(source.getCadenceRpm()).toBe(95)
  })

  it('is null when the reading is stale', () => {
    let t = 10_000
    const source = createStoreSource(() => t)
    useLiveStore.setState({ latest: reading(88, t) })
    expect(source.getCadenceRpm()).toBe(88)
    t += STALE_AFTER_MS + 1
    expect(source.getCadenceRpm()).toBeNull()
  })

  it('defaults to Date.now', () => {
    const spy = vi.spyOn(Date, 'now').mockReturnValue(50_000)
    useLiveStore.setState({ latest: reading(70, 50_000) })
    expect(createStoreSource().getCadenceRpm()).toBe(70)
    expect(spy).toHaveBeenCalled()
  })
})
