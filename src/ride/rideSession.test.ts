import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SimTrainer } from '../devices/sim/simTrainer'
import type { TrainerDevice } from '../devices/types'
import { buildRoute } from '../route/profile'
import type { GpxPoint, Route } from '../route/types'
import { DEFAULT_SETTINGS, type Settings } from '../storage/settings'
import { Recorder } from '../record/recorder'
import { RideSession, TICK_MS, type RideSnapshot } from './rideSession'
import { RouteProgram } from './routeProgram'
import { workoutRoad } from '../workout/road'
import type { Workout } from '../workout/types'
import { WorkoutProgram } from './workoutProgram'

function line(n: number, dLat: number, ele: (i: number) => number | null): GpxPoint[] {
  return Array.from({ length: n }, (_, i) => ({ lat: i * dLat, lon: 0, eleM: ele(i) }))
}

/** Records every grade written. */
class RecTrainer extends SimTrainer {
  calls: number[] = []
  override async setSimulation(g: number): Promise<void> {
    this.calls.push(g)
    await super.setSimulation(g)
  }
}
class RejectTrainer extends RecTrainer {
  override async setSimulation(g: number): Promise<void> {
    this.calls.push(g)
    throw new Error('rejected')
  }
}

const climb = () => buildRoute('climb', line(11, 0.0009, (i) => 100 + 5 * i))
const settings: Settings = { ...DEFAULT_SETTINGS, riderKg: 75, bikeKg: 9, trainerDifficultyPct: 100 }

function setup(o: { route?: Route; trainer?: () => TrainerDevice | null; power?: () => number | null; settings?: Settings } = {}) {
  const snaps: RideSnapshot[] = []
  const session = new RideSession({
    program: new RouteProgram(o.route ?? climb()),
    getSettings: () => o.settings ?? settings,
    getPowerW: o.power ?? (() => 200),
    getTrainer: o.trainer ?? (() => null),
    now: Date.now,
    onSnapshot: (s) => snaps.push(s),
  })
  return { session, snaps, last: () => snaps[snaps.length - 1] }
}
const run = (ms: number) => vi.advanceTimersByTimeAsync(ms)

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('RideSession', () => {
  it('writes 0% first, then follows the grade at most 2 points per second', async () => {
    const t = new RecTrainer()
    await t.connect()
    const { session, last } = setup({ trainer: () => t })
    await session.start()
    expect(t.calls[0]).toBe(0)
    let prev = 0
    for (let s = 0; s < 10; s++) {
      await run(1000)
      expect(t.gradePercent - prev).toBeLessThanOrEqual(2.0001)
      prev = t.gradePercent
    }
    expect(t.gradePercent).toBeGreaterThan(0)
    expect(t.gradePercent).toBeLessThanOrEqual(5)
    expect(last().status).toBe('riding')
    expect(last().trainerGradePct).toBe(t.gradePercent)
    await session.stop()
  })

  it('ride start writes the 0% baseline exactly once', async () => {
    const t = new RecTrainer()
    await t.connect()
    const { session } = setup({ trainer: () => t })
    await session.start()
    expect(t.calls).toEqual([0])
    await run(500)
    expect(t.calls.filter((g) => g === 0).length).toBe(1)
    await session.stop()
  })

  it('difficulty 50 halves the trainer grade but not the avatar grade', async () => {
    const t = new RecTrainer()
    await t.connect()
    const { session, last } = setup({ trainer: () => t, settings: { ...settings, trainerDifficultyPct: 50 } })
    await session.start()
    await run(10_000)
    expect(t.gradePercent).toBeGreaterThan(2.2)
    expect(t.gradePercent).toBeLessThan(2.8)
    expect(last().gradePct).toBeGreaterThan(4.5)
    await session.stop()
  })

  it('coasts without a power source', async () => {
    const { session, last } = setup({ power: () => null })
    await session.start()
    await run(10_000)
    expect(last().speedMs).toBe(0)
    expect(last().status).toBe('riding')
    await session.stop()
  })

  it('a 60 s gap between ticks advances at most 2 s and writes at most one grade', async () => {
    const t = new RecTrainer()
    await t.connect()
    const { session, last } = setup({ trainer: () => t })
    await session.start()
    await run(2000)
    const before = last().elapsedS
    const calls = t.calls.length
    vi.setSystemTime(Date.now() + 60_000)
    await run(TICK_MS)
    expect(last().elapsedS - before).toBeLessThanOrEqual(2 + TICK_MS / 1000)
    expect(t.calls.length - calls).toBeLessThanOrEqual(1)
    await session.stop()
  })

  it('stop returns the grade to 0 and clears the timer', async () => {
    const t = new RecTrainer()
    await t.connect()
    const { session, snaps, last } = setup({ trainer: () => t })
    await session.start()
    await run(10_000)
    expect(t.gradePercent).toBeGreaterThan(0)
    await session.stop()
    expect(t.gradePercent).toBe(0)
    expect(last().status).toBe('finished')
    expect(last().endReason).toBe('stopped')
    const n = snaps.length
    await run(5000)
    expect(snaps.length).toBe(n)
  })

  it('route end sets endReason and releases the trainer', async () => {
    const t = new RecTrainer()
    await t.connect()
    const flat = buildRoute('flat', line(6, 0.0009, () => 100))
    const { session, last } = setup({ route: flat, trainer: () => t, power: () => 400 })
    await session.start()
    for (let i = 0; i < 120 && last().status !== 'finished'; i++) await run(1000)
    expect(last().status).toBe('finished')
    expect(last().endReason).toBe('route-end')
    expect(t.gradePercent).toBe(0)
  })

  it('rides without a trainer and picks one up mid-ride', async () => {
    let trainer: TrainerDevice | null = null
    const { session, last } = setup({ trainer: () => trainer })
    await session.start()
    await run(3000)
    expect(last().hasTrainer).toBe(false)
    expect(last().distanceM).toBeGreaterThan(0)
    const t = new RecTrainer()
    await t.connect()
    trainer = t
    await run(8000)
    expect(t.calls[0]).toBe(0)
    expect(t.gradePercent).toBeGreaterThan(0)
    expect(last().hasTrainer).toBe(true)
    await session.stop()
  })

  it('a trainer that is still reconnecting at start gets 0 then the grade once back', async () => {
    const t = new RecTrainer()
    await t.connect()
    t.disconnectForTest()
    expect(t.status).toBe('reconnecting')
    const { session, last } = setup({ trainer: () => t })
    await session.start()
    await run(1000)
    expect(t.calls).toEqual([])
    expect(last().distanceM).toBeGreaterThan(0)
    await run(8000)
    expect(t.calls[0]).toBe(0)
    expect(t.gradePercent).toBeGreaterThan(0)
    await session.stop()
  })

  it('a replaced trainer: the new one gets 0 first, the old one nothing more', async () => {
    const a = new RecTrainer()
    const b = new RecTrainer()
    await a.connect()
    await b.connect()
    let cur: TrainerDevice = a
    const { session } = setup({ trainer: () => cur })
    await session.start()
    await run(5000)
    const aCalls = a.calls.length
    cur = b
    await run(5000)
    expect(b.calls[0]).toBe(0)
    expect(b.gradePercent).toBeGreaterThan(0)
    expect(a.calls.length).toBe(aCalls)
    await session.stop()
  })

  it('keeps riding when every trainer write is rejected', async () => {
    const t = new RejectTrainer()
    await t.connect()
    const { session, last } = setup({ trainer: () => t })
    await session.start()
    await run(5000)
    const d = last().distanceM
    await run(5000)
    expect(last().distanceM).toBeGreaterThan(d)
    expect(last().speedMs).toBeGreaterThan(0)
    await session.stop()
  })

  it('pause freezes distance and time; resume does not add the paused time', async () => {
    const { session, last } = setup()
    await session.start()
    await run(5000)
    session.pause()
    const frozen = last()
    expect(frozen.status).toBe('paused')
    await run(30_000)
    expect(last().distanceM).toBe(frozen.distanceM)
    expect(last().elapsedS).toBe(frozen.elapsedS)
    session.resume()
    await run(1000)
    expect(last().elapsedS - frozen.elapsedS).toBeLessThanOrEqual(1.5)
    expect(last().elapsedS).toBeGreaterThan(frozen.elapsedS)
    await session.stop()
  })

  it('pause releases the trainer to 0% and resume ramps back without a jump', async () => {
    const t = new RecTrainer()
    await t.connect()
    const { session, last } = setup({ trainer: () => t })
    await session.start()
    await run(10_000)
    expect(t.gradePercent).toBeGreaterThan(2)
    session.pause()
    await run(10)
    expect(t.gradePercent).toBe(0)
    expect(last().trainerGradePct).toBe(0)
    await run(5000)
    expect(t.gradePercent).toBe(0)
    session.resume()
    let prev = 0
    const writes = t.calls.length
    for (let s = 0; s < 6; s++) {
      await run(1000)
      expect(t.gradePercent - prev).toBeLessThanOrEqual(2.0001)
      prev = t.gradePercent
    }
    expect(t.calls.length).toBeGreaterThan(writes)
    expect(t.gradePercent).toBeGreaterThan(0)
    await session.stop()
  })

  it('safety chain: a spike in the GPX never reaches the trainer', async () => {
    const t = new RecTrainer()
    await t.connect()
    const route = buildRoute('spiked', line(21, 0.0009, (i) => (i === 10 ? 150 : 100)))
    const { session, last } = setup({ route, trainer: () => t, power: () => 250 })
    await session.start()
    for (let i = 0; i < 900 && last().status !== 'finished'; i++) await run(1000)
    expect(last().status).toBe('finished')
    expect(t.calls.length).toBeGreaterThan(1)
    for (const g of t.calls) expect(Math.abs(g)).toBeLessThanOrEqual(1)
  })
})

describe('RideSession auto-pause', () => {
  const autoSetup = (o: { program?: RouteProgram | WorkoutProgram; auto?: () => boolean } = {}) => {
    const state = { pedalling: true, auto: true }
    const snaps: RideSnapshot[] = []
    const recorder = new Recorder({ id: 'r', name: 'r', mode: 'route', startT: Date.now() })
    const session = new RideSession({
      program: o.program ?? new RouteProgram(climb()),
      getSettings: () => settings,
      getPowerW: () => (state.pedalling ? 200 : null),
      getTrainer: () => null,
      now: Date.now,
      getPedalling: () => state.pedalling,
      get autoPause() {
        return o.auto ? o.auto() : state.auto
      },
      onSnapshot: (s) => {
        snaps.push(s)
        recorder.observe({ nowMs: Date.now(), snapshot: s, cadenceRpm: null, hrBpm: null })
      },
    })
    return { session, state, recorder, last: () => snaps[snaps.length - 1] }
  }

  it('pauses after 3 s without pedalling and resumes when pedalling returns', async () => {
    const { session, state, last } = autoSetup()
    await session.start()
    await run(5000)
    expect(last().status).toBe('riding')
    expect(last().pausedBy).toBeNull()
    state.pedalling = false
    await run(2000)
    expect(last().status).toBe('riding')
    await run(1500)
    expect(last().status).toBe('paused')
    expect(last().pausedBy).toBe('auto')
    const d = last().distanceM
    await run(5000)
    expect(last().distanceM).toBe(d)
    state.pedalling = true
    await run(500)
    expect(last().status).toBe('riding')
    expect(last().pausedBy).toBeNull()
    await run(2000)
    expect(last().distanceM).toBeGreaterThan(d)
    await session.stop()
  })

  it('a brief stop shorter than 3 s does not pause', async () => {
    const { session, state, last } = autoSetup()
    await session.start()
    for (let i = 0; i < 3; i++) {
      state.pedalling = false
      await run(2000)
      state.pedalling = true
      await run(1000)
    }
    expect(last().status).toBe('riding')
    await session.stop()
  })

  it('never auto-resumes a manual pause', async () => {
    const { session, last } = autoSetup()
    await session.start()
    await run(2000)
    session.pause()
    expect(last().pausedBy).toBe('user')
    await run(10_000)
    expect(last().status).toBe('paused')
    expect(last().pausedBy).toBe('user')
    session.resume()
    expect(last().status).toBe('riding')
    expect(last().pausedBy).toBeNull()
    await session.stop()
  })

  it('pressing pause during an auto-pause makes it manual', async () => {
    const { session, state, last } = autoSetup()
    await session.start()
    await run(1000)
    state.pedalling = false
    await run(4000)
    expect(last().pausedBy).toBe('auto')
    session.pause()
    expect(last().pausedBy).toBe('user')
    state.pedalling = true
    await run(5000)
    expect(last().status).toBe('paused')
    await session.stop()
  })

  it('workout rides never auto-pause', async () => {
    const w: Workout = { id: 'w', name: 'w', blocks: [{ kind: 'steady', durationS: 600, targetPct: 80 }] }
    const { session, state, last } = autoSetup({ program: new WorkoutProgram(w, workoutRoad(w)) })
    state.pedalling = false
    await session.start()
    await run(15_000)
    expect(last().status).toBe('riding')
    expect(last().mode).toBe('workout')
    await session.stop()
  })

  it('the setting off disables it, and switching it off while auto-paused resumes the ride', async () => {
    const { session, state, last } = autoSetup()
    state.auto = false
    state.pedalling = false
    await session.start()
    await run(10_000)
    expect(last().status).toBe('riding')
    state.auto = true
    await run(4000)
    expect(last().pausedBy).toBe('auto')
    state.auto = false
    await run(500)
    expect(last().status).toBe('riding')
    await session.stop()
  })

  it('the recorder sees no samples while auto-paused', async () => {
    const { session, state, recorder, last } = autoSetup()
    await session.start()
    await run(6000)
    state.pedalling = false
    await run(3500)
    expect(last().pausedBy).toBe('auto')
    const during = recorder.samples.length
    await run(20_000)
    expect(recorder.samples.length).toBe(during)
    state.pedalling = true
    await run(4000)
    expect(recorder.samples.length).toBeGreaterThan(during)
    expect(recorder.meta.events.map((e) => e.kind)).toEqual(['start', 'stop', 'start'])
    await session.stop()
  })
})

/** Records every ERG write with its time. */
class ErgRecTrainer extends RecTrainer {
  erg: { w: number; at: number }[] = []
  override async setTargetPower(w: number): Promise<void> {
    this.erg.push({ w, at: Date.now() })
    await super.setTargetPower(w)
  }
}

describe('RideSession with a workout program', () => {
  const workoutSetup = (blocks: Workout['blocks'], t: TrainerDevice, power: () => number | null, ftpW = 200) => {
    const snaps: RideSnapshot[] = []
    const w: Workout = { id: 'w', name: 'w', blocks }
    const session = new RideSession({
      program: new WorkoutProgram(w, workoutRoad(w)),
      getSettings: () => ({ ...settings, ftpW }),
      getPowerW: power,
      getTrainer: () => t,
      now: Date.now,
      onSnapshot: (s) => snaps.push(s),
    })
    return { session, last: () => snaps[snaps.length - 1] }
  }

  it('resumes after a pause at 320 W with rises of at most 50 W, one second apart', async () => {
    const t = new ErgRecTrainer()
    await t.connect()
    const { session, last } = workoutSetup([{ kind: 'steady', durationS: 600, targetPct: 160 }], t, () => 320)
    await session.start()
    await run(5000)
    expect(last().mode).toBe('workout')
    session.pause()
    await run(3000)
    expect(t.erg.map((e) => e.w)).toEqual([320, 50]) // first write engages ERG even at the same power
    const clock = last().workout!.clockS
    session.resume()
    await run(8000)
    expect(last().workout!.clockS).toBeGreaterThan(clock + 5)
    let prev = t.erg[0]
    for (const e of t.erg.slice(1)) {
      expect(e.w - prev.w).toBeLessThanOrEqual(50)
      expect(e.at - prev.at).toBeGreaterThanOrEqual(1000)
      prev = e
    }
    expect(prev.w).toBe(320)
  })

  it('ends with the last step, reports workout-end and releases to SIM 0 %', async () => {
    const t = new ErgRecTrainer()
    await t.connect()
    const { session, last } = workoutSetup([{ kind: 'steady', durationS: 5, targetPct: 100 }], t, () => 150)
    await session.start()
    await run(8000)
    expect(last().status).toBe('finished')
    expect(last().endReason).toBe('workout-end')
    expect(t.controlMode).toBe('sim')
    expect(t.gradePercent).toBe(0)
  })

  it('holds the rider at the end of the road while the workout continues', async () => {
    const t = new ErgRecTrainer()
    await t.connect()
    const { session, last } = workoutSetup([{ kind: 'steady', durationS: 300, targetPct: 50 }], t, () => 1000)
    await session.start()
    for (let i = 0; i < 200 && last().distanceM < last().workout!.totalS * 20; i++) await run(1000)
    await run(5000)
    expect(last().finished).toBe(false)
    expect(last().status).toBe('riding')
  })
})
