import type { DeviceKind, SensorReading } from '../devices/types'

export interface LatestReading {
  reading: SensorReading
  at: number
}
/** M1: derived from the trainer's control mode (erg → workout, otherwise route). */
export type RideMode = 'route' | 'workout'
export interface DisplayMetric {
  value: number | null
  sourceName: string | null
}
export interface DisplayMetrics {
  power: DisplayMetric
  cadence: DisplayMetric
  speedKmh: DisplayMetric
  heartRate: DisplayMetric
}

/** A value with no fresh reading for this long displays as "—". */
export const STALE_AFTER_MS = 3000

/** Source label for speed computed by the ride physics instead of read from the trainer. */
export const VIRTUAL_SPEED_SOURCE = 'Ride physics'

const NONE: DisplayMetric = { value: null, sourceName: null }

export function selectDisplayMetrics(input: {
  latest: Partial<Record<DeviceKind, LatestReading>>
  names: Partial<Record<DeviceKind, string>>
  mode: RideMode
  preferredPowerSource: 'powerMeter' | 'trainer'
  now: number
  /** Route mode: simulated speed replaces the trainer's own reading. */
  virtualSpeedKmh?: number | null
}): DisplayMetrics {
  const { latest, names, mode, preferredPowerSource, now, virtualSpeedKmh } = input

  /** First source in `kinds` that is fresh and has the field. */
  const pick = (kinds: DeviceKind[], field: keyof SensorReading): DisplayMetric => {
    for (const kind of kinds) {
      const l = latest[kind]
      const value = l?.reading[field]
      if (l && value !== undefined && now - l.at < STALE_AFTER_MS) {
        return { value, sourceName: names[kind] ?? null }
      }
    }
    return NONE
  }

  const otherPower = preferredPowerSource === 'trainer' ? 'powerMeter' : 'trainer'
  return {
    // Workout (ERG): power always comes from the trainer. Route (SIM): preferred, then the other.
    power: pick(mode === 'workout' ? ['trainer'] : [preferredPowerSource, otherPower], 'power'),
    cadence: pick(['powerMeter', 'trainer'], 'cadence'),
    speedKmh:
      typeof virtualSpeedKmh === 'number'
        ? { value: virtualSpeedKmh, sourceName: VIRTUAL_SPEED_SOURCE }
        : pick(['trainer'], 'speedKmh'),
    heartRate: pick(['heartRate'], 'heartRate'),
  }
}
