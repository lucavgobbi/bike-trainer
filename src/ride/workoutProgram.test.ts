import { describe, expect, it, vi } from 'vitest'
import type { TrainerDevice } from '../devices/types'
import { buildRoute } from '../route/profile'
import { DEFAULT_SETTINGS } from '../storage/settings'
import type { Workout } from '../workout/types'
import type { ProgramTick } from './program'
import { WorkoutProgram } from './workoutProgram'

const road = buildRoute('r', Array.from({ length: 6 }, (_, i) => ({ lat: i * 0.0009, lon: 0, eleM: 100 })))
const flush = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve()
}
const wk = (blocks: Workout['blocks']): Workout => ({ id: 'w', name: 'w', blocks })

function harness(workout: Workout, ftpW = 200) {
  const writes: { w: number; at: number }[] = []
  const sims: number[] = []
  const fake = {
    status: 'connected',
    setTargetPower: vi.fn<(w: number) => Promise<void>>((w) => {
      writes.push({ w, at: h.now })
      return Promise.resolve()
    }),
    setSimulation: vi.fn<(g: number) => Promise<void>>((g) => {
      sims.push(g)
      return Promise.resolve()
    }),
  }
  const program = new WorkoutProgram(workout, road)
  const h = {
    now: 0,
    power: null as number | null,
    trainerOn: true,
    writes,
    sims,
    fake,
    program,
    tick(): ProgramTick {
      return {
        nowMs: h.now,
        dtS: 1,
        state: { distanceM: 0, elapsedS: 0, speedMs: 0, gradePct: 0, eleM: 0, lat: 0, lon: 0, finished: false },
        trainer: h.trainerOn ? (fake as unknown as TrainerDevice) : null,
        trainerPowerW: h.power,
        settings: { ...DEFAULT_SETTINGS, ftpW },
      }
    },
    /** Advance n seconds, one tick per second. */
    async run(n: number) {
      for (let i = 0; i < n; i++) {
        h.now += 1000
        program.tick(h.tick())
        await flush()
      }
    },
    snap() {
      const part = program.snapshotPart()
      if (part.mode !== 'workout') throw new Error('not workout')
      return part.workout
    },
  }
  return h
}

describe('WorkoutProgram', () => {
  it('follows step targets × FTP, stepping up 50 W at a time', async () => {
    const h = harness(wk([{ kind: 'steady', durationS: 5, targetPct: 100 }, { kind: 'steady', durationS: 5, targetPct: 150 }]))
    await h.program.start(h.tick())
    await h.run(10)
    expect(h.writes.map((x) => x.w)).toEqual([100, 150, 200, 250, 300])
    expect(h.snap().targetW).toBeNull() // finished: no step left
    expect(h.program.finished()).toBe(true)
  })

  it('re-sends a ramp about once per second', async () => {
    const h = harness(wk([{ kind: 'ramp', durationS: 100, fromPct: 50, toPct: 100 }]))
    await h.program.start(h.tick())
    await h.run(30)
    const ws = h.writes.map((x) => x.w)
    expect(ws.length).toBeGreaterThanOrEqual(25)
    expect(ws.every((w, i) => i === 0 || w >= ws[i - 1])).toBe(true)
    expect(ws[ws.length - 1]).toBeGreaterThanOrEqual(115)
  })

  it('skipStep moves the clock to the next step', async () => {
    const h = harness(wk([{ kind: 'steady', durationS: 60, targetPct: 50 }, { kind: 'steady', durationS: 60, targetPct: 100 }]))
    await h.program.start(h.tick())
    await h.run(3)
    expect(h.snap().step?.index).toBe(0)
    h.program.skipStep()
    expect(h.snap().step?.index).toBe(1)
    expect(h.snap().clockS).toBe(60)
    expect(h.snap().next).toBeNull()
    h.program.skipStep()
    expect(h.program.finished()).toBe(true)
  })

  it('intensity scales both ends of a ramp, clamps and rounds to 5', async () => {
    const h = harness(wk([{ kind: 'ramp', durationS: 100, fromPct: 50, toPct: 100 }]))
    await h.program.start(h.tick())
    h.program.setIntensity(110)
    expect(h.snap().intensityPct).toBe(110)
    expect(h.snap().targetW).toBe(110) // 50 % of 200 W × 1.1
    h.program.skipStep()
    h.program.setIntensity(500)
    expect(h.snap().intensityPct).toBe(150)
    h.program.setIntensity(0)
    expect(h.snap().intensityPct).toBe(50)
    h.program.setIntensity(103)
    expect(h.snap().intensityPct).toBe(105)
    h.program.setIntensity(NaN)
    expect(h.snap().intensityPct).toBe(105)
  })

  it('holds the clock while the trainer is missing, then ramps from 50 W', async () => {
    const h = harness(wk([{ kind: 'steady', durationS: 600, targetPct: 150 }]))
    await h.program.start(h.tick())
    await h.run(5)
    const clock = h.snap().clockS
    const written = h.writes.length
    h.trainerOn = false
    await h.run(10)
    expect(h.snap().clockS).toBe(clock)
    expect(h.snap().waitingForTrainer).toBe(true)
    expect(h.writes.length).toBe(written)
    h.trainerOn = true
    h.power = null
    await h.run(1)
    expect(h.snap().waitingForTrainer).toBe(false)
    expect(h.writes[h.writes.length - 1].w).toBe(100) // 50 W + one 50 W rise, not the 300 W target
    await h.run(1)
    expect(h.writes[h.writes.length - 1].w).toBe(150)
  })

  it('ramps from the trainer power when it returns', async () => {
    const h = harness(wk([{ kind: 'steady', durationS: 600, targetPct: 150 }]))
    await h.program.start(h.tick())
    h.trainerOn = false
    await h.run(2)
    h.trainerOn = true
    h.power = 180
    await h.run(1)
    expect(h.writes[h.writes.length - 1].w).toBe(230)
  })

  it('waits at start when there is no trainer', async () => {
    const h = harness(wk([{ kind: 'steady', durationS: 60, targetPct: 100 }]))
    h.trainerOn = false
    await h.program.start(h.tick())
    await h.run(5)
    expect(h.snap().clockS).toBe(0)
    expect(h.snap().waitingForTrainer).toBe(true)
    expect(h.program.snapshotPart()).toMatchObject({ hasTrainer: false })
  })

  it('pause drops to 50 W at once; resume ramps back up by 50 W per second', async () => {
    const h = harness(wk([{ kind: 'steady', durationS: 600, targetPct: 160 }]), 200)
    h.power = 320
    await h.program.start(h.tick())
    await h.run(3)
    // Already at 320 W, but the first write is still sent so the trainer really enters ERG.
    expect(h.writes).toEqual([{ w: 320, at: 1000 }])
    await h.program.pause()
    await flush()
    const pausedAt = h.now
    expect(h.writes[1]).toEqual({ w: 50, at: pausedAt })
    const clock = h.snap().clockS
    h.now += 5000
    h.program.resume(h.tick())
    await h.run(8)
    expect(h.snap().clockS).toBe(clock + 8)
    let prev = 50
    let prevAt = pausedAt
    for (const { w, at } of h.writes.slice(2)) {
      expect(w - prev).toBeLessThanOrEqual(50)
      expect(at - prevAt).toBeGreaterThanOrEqual(1000)
      prev = w
      prevAt = at
    }
    expect(prev).toBe(320)
  })

  it('resuming before the pause write has landed still ramps up from 50 W', async () => {
    const h = harness(wk([{ kind: 'steady', durationS: 600, targetPct: 160 }]))
    await h.program.start(h.tick())
    await h.run(6) // ramps 100…320 W
    expect(h.writes[h.writes.length - 1].w).toBe(320)
    const before = h.writes.length
    void h.program.pause() // write not flushed yet: lastSentW is still 320
    h.now += 100
    h.program.resume(h.tick())
    await flush()
    await h.run(3)
    const after = h.writes.slice(before).map((x) => x.w)
    expect(after[0]).toBe(50)
    let prev = 50
    for (const w of after.slice(1)) {
      expect(w - prev).toBeLessThanOrEqual(50)
      prev = w
    }
    expect(after.length).toBeGreaterThan(1)
  })

  it('a free step releases to SIM 0 % once, then ramps back up from the trainer power', async () => {
    const h = harness(wk([
      { kind: 'steady', durationS: 3, targetPct: 100 },
      { kind: 'free', durationS: 4 },
      { kind: 'steady', durationS: 10, targetPct: 200 },
    ]))
    await h.program.start(h.tick())
    await h.run(3)
    const before = h.writes.length
    await h.run(3)
    expect(h.sims).toEqual([0])
    expect(h.writes.length).toBe(before)
    expect(h.snap().targetW).toBeNull()
    h.power = 120
    await h.run(1)
    expect(h.writes[h.writes.length - 1].w).toBe(170)
  })

  it('finishes at the last step and releases to SIM 0 %', async () => {
    const h = harness(wk([{ kind: 'steady', durationS: 3, targetPct: 50 }]))
    await h.program.start(h.tick())
    await h.run(2)
    expect(h.program.finished()).toBe(false)
    await h.run(1)
    expect(h.program.finished()).toBe(true)
    await h.program.release()
    expect(h.sims).toEqual([0])
  })

  it('captures FTP at start only', async () => {
    const h = harness(wk([{ kind: 'steady', durationS: 60, targetPct: 100 }]), 200)
    await h.program.start(h.tick())
    expect(h.snap().ftpW).toBe(200)
    const t = h.tick()
    t.settings = { ...t.settings, ftpW: 400 }
    h.program.tick(t)
    expect(h.snap().targetW).toBe(200)
  })

  it('fills the trace once per workout second, leaving skipped seconds empty', async () => {
    const h = harness(wk([{ kind: 'steady', durationS: 20, targetPct: 100 }]))
    await h.program.start(h.tick())
    const trace = h.snap().trace
    expect(trace.length).toBe(20)
    h.power = 111
    await h.run(3)
    expect(h.snap().traceLen).toBe(3)
    expect(h.snap().trace).toBe(trace) // same array, mutated
    expect(Array.from(trace.slice(0, 3))).toEqual([111, 111, 111])
    h.program.skipStep()
    await h.run(1)
    expect(h.snap().traceLen).toBe(20)
    expect(trace[10]).toBeNaN()
  })
})
