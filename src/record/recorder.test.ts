import { describe, expect, it } from 'vitest'
import type { WorkoutSnapshot } from '../ride/program'
import type { RideSnapshot } from '../ride/rideSession'
import { Recorder } from './recorder'

const META = { id: 'r1', name: 'Test', mode: 'route' as const, startT: 1_000_000 }

interface Opts {
  elapsedS: number
  status?: RideSnapshot['status']
  mode?: 'route' | 'workout'
  powerW?: number | null
  step?: number
}

function snap(o: Opts): RideSnapshot {
  const mode = o.mode ?? 'route'
  return {
    distanceM: o.elapsedS * 8,
    elapsedS: o.elapsedS,
    speedMs: 8,
    gradePct: 0,
    eleM: 100 + o.elapsedS,
    lat: 10,
    lon: 20,
    finished: false,
    status: o.status ?? 'riding',
    endReason: null,
    powerW: o.powerW === undefined ? 200 : o.powerW,
    mode,
    trainerGradePct: null,
    hasTrainer: true,
    pausedBy: o.status === 'paused' ? 'user' : null,
    ...(mode === 'workout' && o.step !== undefined
      ? { workout: { step: { index: o.step, label: `Step ${o.step}` } } as unknown as WorkoutSnapshot }
      : {}),
  }
}

const feed = (rec: Recorder, from: number, to: number, o: Omit<Opts, 'elapsedS'> = {}, hr: number | null = 140) => {
  for (let ms = from; ms <= to; ms += 250) {
    rec.observe({ nowMs: META.startT + ms, snapshot: snap({ ...o, elapsedS: ms / 1000 }), cadenceRpm: 90, hrBpm: hr })
  }
}

describe('Recorder', () => {
  it('records one sample per riding second', () => {
    const rec = new Recorder(META)
    feed(rec, 250, 10_000)
    expect(rec.samples).toHaveLength(10)
    expect(rec.samples.map((s) => s.elapsedS)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
    expect(rec.samples[0]).toMatchObject({ powerW: 200, cadenceRpm: 90, hrBpm: 140, speedMs: 8 })
  })

  it('records no samples while paused and logs stop/start events', () => {
    const rec = new Recorder(META)
    feed(rec, 250, 3000)
    rec.observe({ nowMs: META.startT + 3250, snapshot: snap({ elapsedS: 3, status: 'paused' }), cadenceRpm: null, hrBpm: null })
    rec.observe({ nowMs: META.startT + 8250, snapshot: snap({ elapsedS: 3, status: 'paused' }), cadenceRpm: null, hrBpm: null })
    expect(rec.samples).toHaveLength(3)
    rec.observe({ nowMs: META.startT + 8500, snapshot: snap({ elapsedS: 3.25 }), cadenceRpm: 90, hrBpm: 140 })
    expect(rec.samples).toHaveLength(3)
    expect(rec.meta.events).toEqual([
      { t: META.startT, kind: 'start' },
      { t: META.startT + 3250, kind: 'stop' },
      { t: META.startT + 8500, kind: 'start' },
    ])
  })

  it('keeps missing values as null gaps, never zero', () => {
    const rec = new Recorder(META)
    for (let ms = 250; ms <= 4000; ms += 250) {
      rec.observe({ nowMs: META.startT + ms, snapshot: snap({ elapsedS: ms / 1000, powerW: null }), cadenceRpm: null, hrBpm: null })
    }
    expect(rec.samples).toHaveLength(4)
    for (const s of rec.samples) expect([s.powerW, s.cadenceRpm, s.hrBpm]).toEqual([null, null, null])
  })

  it('starts a lap on each workout step change, including skipped steps', () => {
    const rec = new Recorder({ ...META, mode: 'workout' })
    feed(rec, 250, 5000, { mode: 'workout', step: 0 })
    feed(rec, 5250, 7000, { mode: 'workout', step: 1 })
    feed(rec, 7250, 9000, { mode: 'workout', step: 2 })
    expect(rec.meta.laps.map((l) => [l.startIndex, l.label])).toEqual([
      [0, 'Step 0'],
      [5, 'Step 1'],
      [7, 'Step 2'],
    ])
  })

  it('gives no lap to a step skipped before any sample was recorded on it', () => {
    const rec = new Recorder({ ...META, mode: 'workout' })
    feed(rec, 250, 5000, { mode: 'workout', step: 0 })
    // Step 1 is seen once, then skipped before a full second passes.
    feed(rec, 5250, 5500, { mode: 'workout', step: 1 })
    feed(rec, 5750, 9000, { mode: 'workout', step: 2 })
    expect(rec.meta.laps.map((l) => [l.startIndex, l.label])).toEqual([
      [0, 'Step 0'],
      [5, 'Step 2'],
    ])
  })

  it('has no lap for steps never reached when the workout stops early', () => {
    const rec = new Recorder({ ...META, mode: 'workout' })
    feed(rec, 250, 4000, { mode: 'workout', step: 0 })
    feed(rec, 4250, 6000, { mode: 'workout', step: 1 })
    rec.finish(META.startT + 6000)
    expect(rec.meta.laps.map((l) => l.label)).toEqual(['Step 0', 'Step 1'])
  })

  it('carries lat/lon and elevation on route samples only', () => {
    const route = new Recorder(META)
    feed(route, 250, 1000)
    expect(route.samples[0]).toMatchObject({ lat: 10, lon: 20, eleM: 101 })
    expect(route.meta.laps.map((l) => l.label)).toEqual(['Ride'])

    const workout = new Recorder({ ...META, mode: 'workout' })
    feed(workout, 250, 1000, { mode: 'workout', step: 0 })
    expect(workout.samples[0]).toMatchObject({ lat: null, lon: null, eleM: null })
  })

  it('drains each sample once and finishes the ride', () => {
    const rec = new Recorder(META)
    feed(rec, 250, 3000)
    expect(rec.drain()).toHaveLength(3)
    expect(rec.drain()).toHaveLength(0)
    feed(rec, 3250, 5000)
    expect(rec.drain()).toHaveLength(2)
    rec.finish(META.startT + 5000)
    expect(rec.meta).toMatchObject({ status: 'finished', endT: META.startT + 5000 })
    feed(rec, 5250, 9000)
    expect(rec.samples).toHaveLength(5)
  })
})
