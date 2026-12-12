import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { SensorReading } from '../types'
import { SimHeartRate } from './simHeartRate'
import { SimPowerMeter } from './simPowerMeter'
import { SimTrainer } from './simTrainer'
import { simRider } from './simRider'

beforeEach(() => {
  vi.useFakeTimers()
  simRider.setState({ power: 150, cadence: 85, powerMeterOffsetPct: 3 })
})
afterEach(() => vi.useRealTimers())

test('simulators are flagged simulated and named', () => {
  expect([new SimTrainer(), new SimPowerMeter(), new SimHeartRate()].map((d) => [d.name, d.simulated])).toEqual([
    ['Sim Trainer', true],
    ['Sim Power Meter', true],
    ['Sim HR', true],
  ])
})

test('SimTrainer in ERG converges to the target', async () => {
  simRider.setState({ power: 100 })
  const t = new SimTrainer()
  const readings: SensorReading[] = []
  t.onReading((r) => readings.push(r))
  await t.connect()
  await t.setTargetPower(200)
  vi.advanceTimersByTime(6000)
  expect(readings).toHaveLength(6)
  expect(Math.abs(readings.at(-1)!.power! - 200)).toBeLessThanOrEqual(5)
  expect(readings.at(-1)!.cadence).toBe(85)
  expect(t.controlMode).toBe('erg')
  await t.disconnect()
})

test('SimTrainer clamps target power to 1500 W', async () => {
  simRider.setState({ power: 100 })
  const t = new SimTrainer()
  const readings: SensorReading[] = []
  t.onReading((r) => readings.push(r))
  await t.connect()
  await t.setTargetPower(5000)
  vi.advanceTimersByTime(12000)
  const last = readings.at(-1)!.power!
  expect(last).toBeLessThanOrEqual(1500)
  expect(last).toBeGreaterThan(1400)
  await t.disconnect()
})

test('SimTrainer in SIM mode reports the rider power and clamps the grade', async () => {
  const t = new SimTrainer()
  const readings: SensorReading[] = []
  t.onReading((r) => readings.push(r))
  await t.connect()
  await t.setSimulation(40)
  expect(t.gradePercent).toBe(20)
  vi.advanceTimersByTime(1000)
  expect(readings[0].power).toBe(150)
  await t.disconnect()
})

test('SimPowerMeter applies the offset', async () => {
  simRider.setState({ power: 200, powerMeterOffsetPct: 3 })
  const pm = new SimPowerMeter()
  const readings: SensorReading[] = []
  pm.onReading((r) => readings.push(r))
  await pm.connect()
  vi.advanceTimersByTime(1000)
  expect(readings).toEqual([{ power: 206, cadence: 85 }])
  await pm.disconnect()
})

test('SimHeartRate rises monotonically toward 150 at 200 W', async () => {
  simRider.setState({ power: 200 })
  const hr = new SimHeartRate()
  const values: number[] = []
  hr.onReading((r) => values.push(r.heartRate!))
  await hr.connect()
  vi.advanceTimersByTime(60000)
  for (let i = 1; i < values.length; i++) expect(values[i]).toBeGreaterThanOrEqual(values[i - 1])
  expect(values[0]).toBeGreaterThan(90)
  expect(values.at(-1)).toBeGreaterThan(145)
  expect(values.at(-1)).toBeLessThanOrEqual(150)
  await hr.disconnect()
})

test('SimHeartRate never exceeds 190 at 1000 W', async () => {
  simRider.setState({ power: 1000 })
  const hr = new SimHeartRate()
  const values: number[] = []
  hr.onReading((r) => values.push(r.heartRate!))
  await hr.connect()
  vi.advanceTimersByTime(300000)
  expect(Math.max(...values)).toBeLessThanOrEqual(190)
  await hr.disconnect()
})

test('disconnectForTest: silent for 2 s, then connected and readings resume', async () => {
  const pm = new SimPowerMeter()
  const readings: SensorReading[] = []
  const statuses: string[] = []
  pm.onReading((r) => readings.push(r))
  pm.onStatus((s) => statuses.push(s))
  await pm.connect()
  vi.advanceTimersByTime(1000)
  expect(readings).toHaveLength(1)

  pm.disconnectForTest()
  expect(pm.status).toBe('reconnecting')
  vi.advanceTimersByTime(1999)
  expect(readings).toHaveLength(1)
  vi.advanceTimersByTime(1)
  expect(pm.status).toBe('connected')
  vi.advanceTimersByTime(1000)
  expect(readings).toHaveLength(2)
  expect(statuses).toEqual(['connected', 'reconnecting', 'connected'])
  await pm.disconnect()
})

test('disconnect during a simulated dropout cancels the reconnect', async () => {
  const pm = new SimPowerMeter()
  await pm.connect()
  pm.disconnectForTest()
  await pm.disconnect()
  vi.advanceTimersByTime(5000)
  expect(pm.status).toBe('disconnected')
})
