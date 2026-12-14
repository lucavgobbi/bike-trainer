import type { RideMeta, RideSample } from './types'

export interface RideTotals {
  movingS: number
  elapsedS: number
  distanceM: number
  avgPowerW: number | null
  maxPowerW: number | null
  npW: number | null
  avgHrBpm: number | null
  avgCadenceRpm: number | null
  ascentM: number | null
}

const NP_WINDOW_S = 30
const NP_MIN_POWER_S = 60
const ASCENT_MIN_STEP_M = 0.1

function mean(values: number[]): number | null {
  if (values.length === 0) return null
  let sum = 0
  for (const v of values) sum += v
  return sum / values.length
}

function present(samples: readonly RideSample[], pick: (s: RideSample) => number | null): number[] {
  const out: number[] = []
  for (const s of samples) {
    const v = pick(s)
    if (v !== null) out.push(v)
  }
  return out
}

/** 30 s rolling mean over riding seconds (gaps skipped), mean of 4th powers, 4th root. */
function normalizedPower(power: number[]): number | null {
  if (power.length < NP_MIN_POWER_S) return null
  let windowSum = 0
  let fourth = 0
  let windows = 0
  for (const [i, p] of power.entries()) {
    windowSum += p
    if (i >= NP_WINDOW_S) windowSum -= power[i - NP_WINDOW_S]
    if (i < NP_WINDOW_S - 1) continue
    fourth += (windowSum / NP_WINDOW_S) ** 4
    windows++
  }
  return (fourth / windows) ** 0.25
}

function ascent(meta: RideMeta, samples: readonly RideSample[]): number | null {
  if (meta.mode !== 'route') return null
  let total = 0
  let prev: number | null = null
  for (const s of samples) {
    if (s.eleM === null) continue
    if (prev !== null && s.eleM - prev > ASCENT_MIN_STEP_M) total += s.eleM - prev
    prev = s.eleM
  }
  return total
}

function totalsOf(meta: RideMeta, samples: readonly RideSample[], ascentSamples: readonly RideSample[], elapsedS: number, distanceM: number): RideTotals {
  const power = present(samples, (s) => s.powerW)
  const cadence = present(samples, (s) => s.cadenceRpm).filter((c) => c > 0)
  return {
    movingS: samples.length,
    elapsedS,
    distanceM,
    avgPowerW: mean(power),
    maxPowerW: power.length > 0 ? Math.max(...power) : null,
    npW: normalizedPower(power),
    avgHrBpm: mean(present(samples, (s) => s.hrBpm)),
    avgCadenceRpm: mean(cadence),
    ascentM: ascent(meta, ascentSamples),
  }
}

const endOf = (meta: RideMeta, samples: readonly RideSample[]) => meta.endT ?? samples.at(-1)?.t ?? meta.startT

export function computeTotals(meta: RideMeta, samples: readonly RideSample[]): RideTotals {
  const elapsedS = Math.max(0, (endOf(meta, samples) - meta.startT) / 1000)
  return totalsOf(meta, samples, samples, elapsedS, samples.at(-1)?.distanceM ?? 0)
}

/** One entry per lap in `meta.laps`; their moving time and distance add up to the session's. */
export function lapTotals(meta: RideMeta, samples: readonly RideSample[]): RideTotals[] {
  const sessionEnd = endOf(meta, samples)
  return meta.laps.map((lap, k) => {
    const next = meta.laps[k + 1]
    const from = Math.min(lap.startIndex, samples.length)
    const to = next ? Math.min(next.startIndex, samples.length) : samples.length
    const slice = samples.slice(from, to)
    const elapsedS = Math.max(0, ((next?.startT ?? sessionEnd) - lap.startT) / 1000)
    const startDist = from > 0 ? samples[from - 1].distanceM : 0
    const distanceM = slice.length > 0 ? slice[slice.length - 1].distanceM - startDist : 0
    // Include the sample before the lap so the climb across the boundary is counted once.
    return totalsOf(meta, slice, samples.slice(Math.max(0, from - 1), to), elapsedS, distanceM)
  })
}
