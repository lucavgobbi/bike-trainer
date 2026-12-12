import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { SimTrainer } from '../devices/sim/simTrainer'
import { buildRoute } from '../route/profile'
import { useLiveStore } from '../state/liveStore'
import { resetSettingsStore } from '../state/settingsStore'
import { useRideStore } from './rideStore'

const route = buildRoute('r', Array.from({ length: 11 }, (_, i) => ({ lat: i * 0.0009, lon: 0, eleM: 100 + 5 * i })))

beforeEach(() => {
  vi.useFakeTimers()
  resetSettingsStore()
})
afterEach(async () => {
  await useRideStore.getState().stopRide()
  useRideStore.getState().reset()
  useLiveStore.getState().detach('trainer')
  vi.useRealTimers()
})

it('start, stop, reset', async () => {
  await useRideStore.getState().startRide(route)
  expect(useRideStore.getState().snapshot.status).toBe('riding')
  await useRideStore.getState().stopRide()
  expect(useRideStore.getState().snapshot.status).toBe('finished')
  useRideStore.getState().reset()
  expect(useRideStore.getState().snapshot.status).toBe('idle')
})

it('starting again stops the first ride and releases its trainer', async () => {
  const t = new SimTrainer()
  await t.connect()
  useLiveStore.getState().attach(t)
  useLiveStore.setState({ latest: { trainer: { reading: { power: 250 }, at: Date.now() } } })
  await useRideStore.getState().startRide(route)
  await vi.advanceTimersByTimeAsync(8000)
  useLiveStore.setState({ latest: { trainer: { reading: { power: 250 }, at: Date.now() } } })
  expect(t.gradePercent).toBeGreaterThan(0)
  await useRideStore.getState().startRide(route)
  expect(t.gradePercent).toBe(0)
  expect(useRideStore.getState().snapshot.status).toBe('riding')
  expect(useRideStore.getState().snapshot.elapsedS).toBeLessThan(1)
})
