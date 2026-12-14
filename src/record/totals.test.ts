import { describe, expect, it } from 'vitest'
import { computeTotals, lapTotals } from './totals'
import type { RideMeta, RideSample } from './types'

const START = 1_000_000

const meta = (over: Partial<RideMeta> = {}): RideMeta => ({
  id: 'r',
  name: 'R',
  mode: 'route',
  startT: START,
  status: 'finished',
  laps: [{ startIndex: 0, startT: START, label: 'Ride' }],
  events: [],
  endT: null,
  ...over,
})

function series(n: number, f: (i: number) => Partial<RideSample> = () => ({})): RideSample[] {
  return Array.from({ length: n }, (_, i) => ({
    t: START + (i + 1) * 1000,
    elapsedS: i + 1,
    powerW: 200,
    cadenceRpm: 90,
    hrBpm: 140,
    speedMs: 8,
    distanceM: (i + 1) * 8,
    eleM: 100,
    lat: 0,
    lon: 0,
    ...f(i),
  }))
}

describe('computeTotals', () => {
  it('constant 200 W gives avg, max and NP of 200', () => {
    const t = computeTotals(meta(), series(600))
    expect(t.avgPowerW).toBeCloseTo(200)
    expect(t.maxPowerW).toBe(200)
    expect(t.npW).toBeCloseTo(200)
    expect(t.movingS).toBe(600)
    expect(t.elapsedS).toBe(600)
    expect(t.distanceM).toBe(4800)
  })

  it('NP exceeds average power for variable effort', () => {
    const t = computeTotals(meta(), series(600, (i) => ({ powerW: Math.floor(i / 30) % 2 === 0 ? 300 : 100 })))
    expect(t.avgPowerW).toBeCloseTo(200)
    expect(t.npW).toBeGreaterThan(210)
  })

  it('has no NP with under 60 s of power', () => {
    expect(computeTotals(meta(), series(59)).npW).toBeNull()
    expect(computeTotals(meta(), series(60)).npW).not.toBeNull()
  })

  it('ignores null power, HR and cadence, and zero cadence', () => {
    const samples = series(100, (i) => (i < 20 ? { powerW: null, hrBpm: null, cadenceRpm: null } : i < 40 ? { cadenceRpm: 0 } : {}))
    const t = computeTotals(meta(), samples)
    expect(t.avgPowerW).toBeCloseTo(200)
    expect(t.avgHrBpm).toBeCloseTo(140)
    expect(t.avgCadenceRpm).toBeCloseTo(90)
    expect(t.movingS).toBe(100)
  })

  it('returns null averages when there is no data', () => {
    const t = computeTotals(meta(), series(10, () => ({ powerW: null, hrBpm: null, cadenceRpm: null })))
    expect([t.avgPowerW, t.maxPowerW, t.npW, t.avgHrBpm, t.avgCadenceRpm]).toEqual([null, null, null, null, null])
    expect(computeTotals(meta(), []).distanceM).toBe(0)
  })

  it('sums ascent for routes only, ignoring tiny steps', () => {
    const samples = series(10, (i) => ({ eleM: 100 + (i < 5 ? i * 2 : 8 - (i - 4) * 0.05) }))
    expect(computeTotals(meta(), samples).ascentM).toBeCloseTo(8)
    expect(computeTotals(meta({ mode: 'workout' }), samples).ascentM).toBeNull()
  })

  it('uses endT for elapsed time, including pauses', () => {
    expect(computeTotals(meta({ endT: START + 700_000 }), series(600)).elapsedS).toBe(700)
  })
})

describe('lapTotals', () => {
  it('splits samples by lap and adds up to the session', () => {
    const laps = [
      { startIndex: 0, startT: START, label: 'A' },
      { startIndex: 100, startT: START + 100_000, label: 'B' },
      { startIndex: 130, startT: START + 130_000, label: 'C' },
    ]
    const m = meta({ laps, endT: START + 300_000 })
    const samples = series(300, (i) => ({ powerW: i < 100 ? 100 : 300 }))
    const parts = lapTotals(m, samples)
    const whole = computeTotals(m, samples)
    expect(parts.map((p) => p.movingS)).toEqual([100, 30, 170])
    expect(parts.reduce((a, p) => a + p.movingS, 0)).toBe(whole.movingS)
    expect(parts.reduce((a, p) => a + p.distanceM, 0)).toBeCloseTo(whole.distanceM)
    expect(parts.reduce((a, p) => a + p.elapsedS, 0)).toBeCloseTo(whole.elapsedS)
    expect(parts[0].avgPowerW).toBe(100)
    expect(parts[2].avgPowerW).toBe(300)
  })

  it('handles a lap with no samples', () => {
    const laps = [
      { startIndex: 0, startT: START, label: 'A' },
      { startIndex: 10, startT: START + 10_000, label: 'B' },
    ]
    const parts = lapTotals(meta({ laps }), series(10))
    expect(parts[1]).toMatchObject({ movingS: 0, distanceM: 0, avgPowerW: null })
  })
})
