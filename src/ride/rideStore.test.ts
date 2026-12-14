import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { SimTrainer } from '../devices/sim/simTrainer'
import { buildRoute } from '../route/profile'
import { useLiveStore } from '../state/liveStore'
import { resetSettingsStore } from '../state/settingsStore'
import { useRideStore } from './rideStore'
import { useRouteSelection } from '../route/selection'
import type { Workout } from '../workout/types'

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

class ErgSpyTrainer extends SimTrainer {
  ergWrites: number[] = []
  override async setTargetPower(w: number): Promise<void> {
    this.ergWrites.push(w)
    await super.setTargetPower(w)
  }
}

const WORKOUT: Workout = { id: 'w', name: 'W', blocks: [{ kind: 'steady', durationS: 600, targetPct: 100 }] }

it('selecting a workout mid-ride changes nothing; after reset the new selection is used; a route ride sends no ERG', async () => {
  const t = new ErgSpyTrainer()
  await t.connect()
  useLiveStore.getState().attach(t)
  useLiveStore.setState({ latest: { trainer: { reading: { power: 250 }, at: Date.now() } } })

  await useRideStore.getState().startRide(route)
  useRouteSelection.getState().selectWorkout(WORKOUT)
  await vi.advanceTimersByTimeAsync(3000)
  const running = useRideStore.getState()
  expect(running.route).toBe(route)
  expect(running.workout).toBeNull()
  expect(running.snapshot.mode).toBe('route')
  expect(t.ergWrites).toEqual([])

  await useRideStore.getState().stopRide()
  useRideStore.getState().reset()
  const { route: road, workout } = useRouteSelection.getState()
  await useRideStore.getState().startRide(road!, workout)
  await vi.advanceTimersByTimeAsync(3000)
  expect(useRideStore.getState().snapshot.mode).toBe('workout')
  expect(useRideStore.getState().workout).toEqual(WORKOUT)
  expect(useRideStore.getState().workout).not.toBe(WORKOUT) // own copy
  expect(t.ergWrites.length).toBeGreaterThan(0)
  const written = t.ergWrites.length

  await useRideStore.getState().stopRide()
  useRideStore.getState().reset()
  expect(t.gradePercent).toBe(0)
  await useRideStore.getState().startRide(route)
  await vi.advanceTimersByTimeAsync(5000)
  expect(useRideStore.getState().snapshot.mode).toBe('route')
  expect(useRideStore.getState().snapshot.workout).toBeUndefined()
  expect(t.ergWrites.length).toBe(written)
  expect(t.controlMode).toBe('sim')
  useRouteSelection.getState().select(null)
})

it('workout mode takes power from the trainer even with a power meter attached', async () => {
  const t = new ErgSpyTrainer()
  await t.connect()
  useLiveStore.getState().attach(t)
  const now = Date.now()
  useLiveStore.setState({
    latest: { trainer: { reading: { power: 120 }, at: now }, powerMeter: { reading: { power: 300 }, at: now } },
    preferredPowerSource: 'powerMeter',
  })
  await useRideStore.getState().startRide(route, WORKOUT)
  await vi.advanceTimersByTimeAsync(1000)
  // The sim trainer streams its own readings; whichever it reported last is the one used, never the meter's 300 W.
  useLiveStore.setState({ latest: { ...useLiveStore.getState().latest, trainer: { reading: { power: 120 }, at: Date.now() } } })
  await vi.advanceTimersByTimeAsync(250)
  expect(useRideStore.getState().snapshot.powerW).toBe(120)
})

it('skipStep and setIntensity reach the running workout and are no-ops for a route ride', async () => {
  const two: Workout = { ...WORKOUT, blocks: [{ kind: 'steady', durationS: 60, targetPct: 80 }, { kind: 'steady', durationS: 60, targetPct: 100 }] }
  await useRideStore.getState().startRide(route, two)
  await vi.advanceTimersByTimeAsync(1000)
  useRideStore.getState().skipStep()
  useRideStore.getState().setIntensity(115)
  await vi.advanceTimersByTimeAsync(500)
  const w = useRideStore.getState().snapshot.workout!
  expect(w.step?.index).toBe(1)
  expect(w.intensityPct).toBe(115)

  await useRideStore.getState().stopRide()
  useRideStore.getState().reset()
  await useRideStore.getState().startRide(route)
  useRideStore.getState().skipStep()
  useRideStore.getState().setIntensity(115)
  await vi.advanceTimersByTimeAsync(500)
  expect(useRideStore.getState().snapshot.workout).toBeUndefined()
})
