import { expect, test } from 'vitest'
import type { DeviceKind } from '../devices/types'
import { VIRTUAL_SPEED_SOURCE, selectDisplayMetrics, type LatestReading, type RideMode } from './metrics'

const names = { trainer: 'KICKR CORE 2', powerMeter: '4iiii', heartRate: 'TICKR' }
const NOW = 10_000

function run(
  latest: Partial<Record<DeviceKind, LatestReading>>,
  mode: RideMode = 'route',
  preferredPowerSource: 'powerMeter' | 'trainer' = 'powerMeter',
) {
  return selectDisplayMetrics({ latest, names, mode, preferredPowerSource, now: NOW })
}

test('route: power and cadence come from the power meter', () => {
  const m = run({
    trainer: { reading: { power: 240 }, at: 9000 },
    powerMeter: { reading: { power: 250, cadence: 88 }, at: 9500 },
  })
  expect(m.power).toEqual({ value: 250, sourceName: '4iiii' })
  expect(m.cadence).toEqual({ value: 88, sourceName: '4iiii' })
})

test('route: a stale power meter falls back to the trainer', () => {
  const m = run({
    trainer: { reading: { power: 240 }, at: 9000 },
    powerMeter: { reading: { power: 250 }, at: 6000 },
  })
  expect(m.power).toEqual({ value: 240, sourceName: 'KICKR CORE 2' })
})

test('route: preferred source trainer wins over a fresh power meter', () => {
  const m = run(
    {
      trainer: { reading: { power: 240 }, at: 9000 },
      powerMeter: { reading: { power: 250 }, at: 9500 },
    },
    'route',
    'trainer',
  )
  expect(m.power).toEqual({ value: 240, sourceName: 'KICKR CORE 2' })
})

test('workout: power is always the trainer, cadence still from the power meter', () => {
  const m = run(
    {
      trainer: { reading: { power: 240, cadence: 90 }, at: 9000 },
      powerMeter: { reading: { power: 250, cadence: 88 }, at: 9500 },
    },
    'workout',
  )
  expect(m.power).toEqual({ value: 240, sourceName: 'KICKR CORE 2' })
  expect(m.cadence).toEqual({ value: 88, sourceName: '4iiii' })
})

test('workout: a stale trainer shows no power, not the power meter', () => {
  const m = run(
    {
      trainer: { reading: { power: 240 }, at: 5000 },
      powerMeter: { reading: { power: 250 }, at: 9500 },
    },
    'workout',
  )
  expect(m.power).toEqual({ value: null, sourceName: null })
})

test('a power meter reading without cadence falls back to trainer cadence', () => {
  const m = run({
    trainer: { reading: { power: 240, cadence: 90 }, at: 9000 },
    powerMeter: { reading: { power: 250 }, at: 9500 },
  })
  expect(m.cadence).toEqual({ value: 90, sourceName: 'KICKR CORE 2' })
})

test('a heart rate 3100 ms old shows nothing', () => {
  const m = run({ heartRate: { reading: { heartRate: 140 }, at: 6900 } })
  expect(m.heartRate).toEqual({ value: null, sourceName: null })
})

test('a fresh heart rate and trainer speed are shown with their sources; zero is a value', () => {
  const m = run({
    heartRate: { reading: { heartRate: 140 }, at: 9000 },
    trainer: { reading: { speedKmh: 0, power: 0 }, at: 9900 },
  })
  expect(m.heartRate).toEqual({ value: 140, sourceName: 'TICKR' })
  expect(m.speedKmh).toEqual({ value: 0, sourceName: 'KICKR CORE 2' })
  expect(m.power).toEqual({ value: 0, sourceName: 'KICKR CORE 2' })
})

test('virtual speed overrides a fresh trainer speed and names Ride physics', () => {
  const latest = { trainer: { reading: { speedKmh: 25.5 }, at: 9900 } }
  const m = selectDisplayMetrics({ latest, names, mode: 'route', preferredPowerSource: 'powerMeter', now: NOW, virtualSpeedKmh: 31.2 })
  expect(m.speedKmh).toEqual({ value: 31.2, sourceName: VIRTUAL_SPEED_SOURCE })
  expect(VIRTUAL_SPEED_SOURCE).toBe('Ride physics')
})

test('null or omitted virtual speed keeps the trainer speed', () => {
  const latest = { trainer: { reading: { speedKmh: 25.5 }, at: 9900 } }
  const base = { latest, names, mode: 'route' as const, preferredPowerSource: 'powerMeter' as const, now: NOW }
  expect(selectDisplayMetrics({ ...base, virtualSpeedKmh: null }).speedKmh).toEqual({ value: 25.5, sourceName: 'KICKR CORE 2' })
  expect(selectDisplayMetrics(base).speedKmh).toEqual({ value: 25.5, sourceName: 'KICKR CORE 2' })
})
