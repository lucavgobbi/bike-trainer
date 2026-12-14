import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { SimTrainer } from '../devices/sim/simTrainer'
import { buildRoute } from '../route/profile'
import { useLiveStore } from '../state/liveStore'
import { resetSettingsStore, useSettingsStore } from '../state/settingsStore'
import { setRideLibrary, useRideStore } from './rideStore'
import { useRouteSelection } from '../route/selection'
import { computeTotals } from '../record/totals'
import type { RideMeta, RideSample } from '../record/types'
import type { RideLibrary } from '../storage/rideLibrary'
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
  setRideLibrary(null)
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

it('records laps for ridden steps only: a skipped step gets a short lap, unreached steps none', async () => {
  setRideLibrary(new MemoryRides() as unknown as RideLibrary)
  const three: Workout = {
    ...WORKOUT,
    blocks: [
      { kind: 'steady', durationS: 60, targetPct: 80 },
      { kind: 'steady', durationS: 60, targetPct: 90 },
      { kind: 'steady', durationS: 60, targetPct: 100 },
    ],
  }
  await useRideStore.getState().startRide(route, three)
  await rideFor(10)
  useRideStore.getState().skipStep()
  await rideFor(3)
  await useRideStore.getState().stopRide()
  const { laps } = useRideStore.getState().recorder!.meta
  expect(laps).toHaveLength(2) // the third step was never reached
  const total = useRideStore.getState().recorder!.samples.length
  expect(laps[0]!.startIndex).toBe(0)
  expect(laps[1]!.startIndex).toBeGreaterThan(5)
  expect(total - laps[1]!.startIndex).toBeLessThanOrEqual(4) // the second step is short
})

/** In-memory stand-in for RideLibrary that follows its append contract. */
class MemoryRides {
  metas: RideMeta[] = []
  samples: RideSample[] = []
  saves = 0
  failing = false
  saveMeta(meta: RideMeta): Promise<void> {
    if (this.failing) return Promise.reject(new Error('Not enough browser storage to save this ride'))
    this.saves++
    this.metas.push(structuredClone(meta))
    return Promise.resolve()
  }
  appendSamples(_id: string, already: number, add: RideSample[]): Promise<void> {
    if (this.failing) return Promise.reject(new Error('Not enough browser storage to save this ride'))
    this.samples = [...this.samples.slice(0, already), ...structuredClone(add)]
    return Promise.resolve()
  }
}

const withPower = (w: number) =>
  useLiveStore.setState({ latest: { trainer: { reading: { power: w, cadence: 90 }, at: Date.now() }, heartRate: { reading: { heartRate: 140 }, at: Date.now() } } })

async function rideFor(seconds: number) {
  for (let s = 0; s < seconds; s++) {
    withPower(250)
    await vi.advanceTimersByTimeAsync(1000)
  }
}

it('records a 30 s ride, autosaves at least three times and stores what the recorder holds', async () => {
  const rides = new MemoryRides()
  setRideLibrary(rides as unknown as RideLibrary)
  await useRideStore.getState().startRide(route)
  await rideFor(30)
  expect(rides.saves).toBeGreaterThanOrEqual(3)
  expect(rides.samples.length).toBeGreaterThan(0)

  await useRideStore.getState().stopRide()
  const { recorder, lastRide, recordingWarning } = useRideStore.getState()
  expect(recordingWarning).toBeNull()
  expect(recorder!.samples.length).toBe(29)
  expect(rides.samples).toEqual(recorder!.samples)
  expect(rides.metas.at(-1)?.status).toBe('finished')
  expect(lastRide?.meta.status).toBe('finished')
  expect(lastRide?.samples).toEqual(recorder!.samples)
  expect(lastRide?.samples[10]).toMatchObject({ powerW: 250, cadenceRpm: 90, hrBpm: 140 })

  useRideStore.getState().reset()
  expect(useRideStore.getState().lastRide).toBeNull()
})

it('a 60 s workout records exactly 60 samples, so moving time is 60 s and NP exists', async () => {
  setRideLibrary(new MemoryRides() as unknown as RideLibrary)
  const short: Workout = { id: 's', name: 'S', blocks: [{ kind: 'steady', durationS: 60, targetPct: 100 }] }
  const t = new SimTrainer()
  await t.connect()
  useLiveStore.getState().attach(t)
  await useRideStore.getState().startRide(route, short)
  await rideFor(61)
  const { snapshot, lastRide } = useRideStore.getState()
  expect(snapshot.status).toBe('finished')
  expect(snapshot.endReason).toBe('workout-end')
  expect(lastRide?.samples).toHaveLength(60)
  const totals = computeTotals(lastRide!.meta, lastRide!.samples)
  expect(totals.movingS).toBe(60)
  expect(totals.npW).not.toBeNull()
})

it('a route ride auto-pauses without fresh pedalling and resumes with cadence or power; the setting turns it off', async () => {
  setRideLibrary(new MemoryRides() as unknown as RideLibrary)
  await useRideStore.getState().startRide(route)
  await rideFor(5)
  expect(useRideStore.getState().snapshot.status).toBe('riding')

  await vi.advanceTimersByTimeAsync(7000) // readings go stale after 3 s, then 3 s idle
  expect(useRideStore.getState().snapshot.status).toBe('paused')
  expect(useRideStore.getState().snapshot.pausedBy).toBe('auto')

  useLiveStore.setState({ latest: { powerMeter: { reading: { cadence: 80 }, at: Date.now() } } })
  await vi.advanceTimersByTimeAsync(500)
  expect(useRideStore.getState().snapshot.status).toBe('riding')

  await vi.advanceTimersByTimeAsync(7000)
  expect(useRideStore.getState().snapshot.pausedBy).toBe('auto')
  useLiveStore.setState({ latest: { trainer: { reading: { power: 0, cadence: 0 }, at: Date.now() } } })
  await vi.advanceTimersByTimeAsync(500)
  expect(useRideStore.getState().snapshot.status).toBe('paused') // zero is not pedalling

  useSettingsStore.getState().update({ autoPauseRoute: false })
  await vi.advanceTimersByTimeAsync(500)
  expect(useRideStore.getState().snapshot.status).toBe('riding')
})

it('flushes on pause', async () => {
  const rides = new MemoryRides()
  setRideLibrary(rides as unknown as RideLibrary)
  await useRideStore.getState().startRide(route)
  await rideFor(3)
  const before = rides.saves
  useRideStore.getState().pauseRide()
  await vi.advanceTimersByTimeAsync(50)
  expect(rides.saves).toBeGreaterThan(before)
  expect(rides.samples.length).toBe(useRideStore.getState().recorder!.samples.length)
})

it('keeps riding and keeps every sample when storage fails', async () => {
  const rides = new MemoryRides()
  rides.failing = true
  setRideLibrary(rides as unknown as RideLibrary)
  await useRideStore.getState().startRide(route)
  await rideFor(25)
  expect(useRideStore.getState().snapshot.status).toBe('riding')
  expect(useRideStore.getState().recordingWarning).toMatch(/storage/)

  await useRideStore.getState().stopRide()
  const { lastRide, recorder, snapshot } = useRideStore.getState()
  expect(snapshot.status).toBe('finished')
  expect(lastRide?.meta.status).toBe('finished')
  expect(lastRide?.samples.length).toBe(24)
  expect(lastRide?.samples).toEqual(recorder!.samples)
  expect(rides.samples).toEqual([])
})

it('a failing store recovers: nothing is lost once saving works again', async () => {
  const rides = new MemoryRides()
  rides.failing = true
  setRideLibrary(rides as unknown as RideLibrary)
  await useRideStore.getState().startRide(route)
  await rideFor(12)
  expect(useRideStore.getState().recordingWarning).not.toBeNull()
  rides.failing = false
  await rideFor(10)
  await useRideStore.getState().stopRide()
  expect(useRideStore.getState().recordingWarning).toBeNull()
  expect(rides.samples).toEqual(useRideStore.getState().recorder!.samples)
})
