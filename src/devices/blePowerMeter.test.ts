import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { createFakeDevice } from '../../test/fakeGatt'
import { ByteLog } from '../ble/byteLog'
import { CYCLING_POWER_MEASUREMENT, CYCLING_POWER_SERVICE, HEART_RATE_MEASUREMENT, HEART_RATE_SERVICE } from '../ble/uuids'
import { BleHeartRate } from './bleHeartRate'
import { BlePowerMeter } from './blePowerMeter'
import type { SensorReading } from './types'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

test('power meter: power always, cadence once two crank events exist', async () => {
  const fake = createFakeDevice({
    name: '4iiii',
    services: { [CYCLING_POWER_SERVICE]: { [CYCLING_POWER_MEASUREMENT]: {} } },
  })
  const log = new ByteLog()
  const pm = new BlePowerMeter(fake, log)
  const readings: SensorReading[] = []
  pm.onReading((r) => readings.push(r))
  await pm.connect()
  const ch = fake.ch(CYCLING_POWER_SERVICE, CYCLING_POWER_MEASUREMENT)

  ch.notify([0x20, 0x00, 0xfa, 0x00, 0x64, 0x00, 0x00, 0x08])
  vi.advanceTimersByTime(1000)
  ch.notify([0x20, 0x00, 0xfa, 0x00, 0x65, 0x00, 0x00, 0x0c])

  expect(readings).toEqual([{ power: 250 }, { power: 250, cadence: 60 }])
  expect(log.entries().at(-1)).toMatchObject({
    direction: 'in',
    hex: '20 00 FA 00 65 00 00 0C',
    decoded: 'power 250 W, cadence 60 rpm',
  })
})

test('power meter reconnects after a drop and keeps delivering', async () => {
  const fake = createFakeDevice({
    name: '4iiii',
    services: { [CYCLING_POWER_SERVICE]: { [CYCLING_POWER_MEASUREMENT]: {} } },
  })
  const pm = new BlePowerMeter(fake, new ByteLog())
  const readings: SensorReading[] = []
  pm.onReading((r) => readings.push(r))
  await pm.connect()
  fake.simulateDisconnect()
  expect(pm.status).toBe('reconnecting')
  await vi.advanceTimersByTimeAsync(1000)
  expect(pm.status).toBe('connected')
  fake.ch(CYCLING_POWER_SERVICE, CYCLING_POWER_MEASUREMENT).notify([0x00, 0x00, 0x2c, 0x01])
  expect(readings).toEqual([{ power: 300 }])
})

test('heart rate: u8 and u16 values, logged', async () => {
  const fake = createFakeDevice({
    name: 'TICKR',
    services: { [HEART_RATE_SERVICE]: { [HEART_RATE_MEASUREMENT]: {} } },
  })
  const log = new ByteLog()
  const hr = new BleHeartRate(fake, log)
  const readings: SensorReading[] = []
  hr.onReading((r) => readings.push(r))
  await hr.connect()
  const ch = fake.ch(HEART_RATE_SERVICE, HEART_RATE_MEASUREMENT)
  ch.notify([0x00, 72])
  ch.notify([0x01, 0x2c, 0x01])
  expect(readings).toEqual([{ heartRate: 72 }, { heartRate: 300 }])
  expect(log.entries()[0]).toMatchObject({ hex: '00 48', decoded: 'heart rate 72 bpm' })
})

test('a malformed packet is logged, not thrown', async () => {
  const fake = createFakeDevice({
    name: 'TICKR',
    services: { [HEART_RATE_SERVICE]: { [HEART_RATE_MEASUREMENT]: {} } },
  })
  const log = new ByteLog()
  const hr = new BleHeartRate(fake, log)
  await hr.connect()
  fake.ch(HEART_RATE_SERVICE, HEART_RATE_MEASUREMENT).notify([0x01])
  expect(log.entries()[0].decoded).toBe('malformed packet')
})
