import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { createFakeDevice, type FakeDevice } from '../../test/fakeGatt'
import { ByteLog } from '../ble/byteLog'
import type { ControlPointError } from '../ble/controlPointQueue'
import { encodeSetSimulation } from '../ble/ftms'
import {
  FTMS_CONTROL_POINT,
  FTMS_FEATURE,
  FTMS_SERVICE,
  INDOOR_BIKE_DATA,
  SUPPORTED_POWER_RANGE,
} from '../ble/uuids'
import { BleTrainer } from './bleTrainer'
import type { SensorReading } from './types'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

/** Feature: SIM + ERG supported. Range 0–2000 W step 1. Control Point answers every op with `result`. */
function makeFake(result = 0x01, startResult = result): FakeDevice {
  return createFakeDevice({
    name: 'KICKR CORE 2',
    services: {
      [FTMS_SERVICE]: {
        [FTMS_FEATURE]: { value: [0x02, 0x40, 0x00, 0x00, 0x08, 0x20, 0x00, 0x00] },
        [SUPPORTED_POWER_RANGE]: { value: [0x00, 0x00, 0xd0, 0x07, 0x01, 0x00] },
        [INDOOR_BIKE_DATA]: {},
        [FTMS_CONTROL_POINT]: {
          onWrite: (bytes, ch) => ch.notify([0x80, bytes[0], bytes[0] === 0x07 ? startResult : result]),
        },
      },
    },
  })
}

function setup(result = 0x01, startResult = result) {
  const fake = makeFake(result, startResult)
  const log = new ByteLog()
  const trainer = new BleTrainer(fake, log)
  const cp = fake.ch(FTMS_SERVICE, FTMS_CONTROL_POINT)
  return { fake, log, trainer, cp }
}

test('connect: requests control, starts, reads capabilities', async () => {
  const { trainer, cp } = setup()
  await trainer.connect()
  expect(cp.writes).toEqual([[0x00], [0x07]])
  expect(trainer.capabilities).toEqual({
    sim: true,
    erg: true,
    powerRange: { min: 0, max: 2000, increment: 1 },
  })
  expect(trainer.status).toBe('connected')
  expect(trainer.name).toBe('KICKR CORE 2')
  expect(trainer.simulated).toBe(false)
})

test('setSimulation clamps the grade; setTargetPower writes ERG', async () => {
  const { trainer, cp } = setup()
  await trainer.connect()
  await trainer.setSimulation(40)
  expect(cp.writes.at(-1)).toEqual(Array.from(encodeSetSimulation({ gradePercent: 20 })))
  expect(trainer.controlMode).toBe('sim')
  await trainer.setTargetPower(250)
  expect(cp.writes.at(-1)).toEqual([0x05, 0xfa, 0x00])
  expect(trainer.controlMode).toBe('erg')
})

test('Indoor Bike Data becomes a reading and a byte log entry', async () => {
  const { fake, log, trainer } = setup()
  const readings: SensorReading[] = []
  trainer.onReading((r) => readings.push(r))
  await trainer.connect()
  fake.ch(FTMS_SERVICE, INDOOR_BIKE_DATA).notify([0x44, 0x00, 0xf6, 0x09, 0xb4, 0x00, 0xfa, 0x00])
  expect(readings).toEqual([{ speedKmh: 25.5, cadence: 90, power: 250 }])
  const entry = log.entries().find((e) => e.characteristic === 'Indoor Bike Data')
  expect(entry).toMatchObject({
    direction: 'in',
    device: 'KICKR CORE 2',
    hex: '44 00 F6 09 B4 00 FA 00',
    decoded: 'power 250 W, cadence 90 rpm, speed 25.5 km/h',
  })
})

test('writes and control point responses are byte-logged with decoded text', async () => {
  const { log, trainer } = setup()
  await trainer.connect()
  await trainer.setTargetPower(250)
  const entries = log.entries().filter((e) => e.characteristic === 'FTMS Control Point')
  expect(entries.map((e) => [e.direction, e.hex, e.decoded])).toEqual([
    ['out', '00', 'request control'],
    ['in', '80 00 01', 'response to op 0x00: success'],
    ['out', '07', 'start/resume'],
    ['in', '80 07 01', 'response to op 0x07: success'],
    ['out', '05 FA 00', 'set target power 250 W'],
    ['in', '80 05 01', 'response to op 0x05: success'],
  ])
})

test('control not permitted on Request Control: connect resolves, onControlError fires', async () => {
  const { trainer, cp } = setup(0x05)
  const errors: ControlPointError[] = []
  trainer.onControlError((e) => errors.push(e))
  await trainer.connect()
  expect(trainer.status).toBe('connected')
  expect(errors).toHaveLength(1)
  expect(errors[0].result).toBe('controlNotPermitted')
  expect(cp.writes).toEqual([[0x00]])
})

test('refused Request Control is retried on the next command once the other app is closed', async () => {
  let result = 0x05
  const fake = createFakeDevice({
    name: 'KICKR CORE 2',
    services: {
      [FTMS_SERVICE]: {
        [FTMS_FEATURE]: { value: [0x02, 0x40, 0x00, 0x00, 0x08, 0x20, 0x00, 0x00] },
        [SUPPORTED_POWER_RANGE]: { value: [0x00, 0x00, 0xd0, 0x07, 0x01, 0x00] },
        [INDOOR_BIKE_DATA]: {},
        [FTMS_CONTROL_POINT]: {
          onWrite: (bytes, ch) => ch.notify([0x80, bytes[0], result]),
        },
      },
    },
  })
  const trainer = new BleTrainer(fake, new ByteLog())
  const cp = fake.ch(FTMS_SERVICE, FTMS_CONTROL_POINT)
  const errors: ControlPointError[] = []
  trainer.onControlError((e) => errors.push(e))
  await trainer.connect()
  expect(errors).toHaveLength(1)

  // Still refused: the command rejects and the error fires again.
  await expect(trainer.setTargetPower(200)).rejects.toMatchObject({ result: 'controlNotPermitted' })
  expect(errors).toHaveLength(2)

  // The other app is closed: Request Control, Start/Resume, then the command.
  result = 0x01
  const before = cp.writes.length
  await trainer.setTargetPower(200)
  expect(cp.writes.slice(before)).toEqual([[0x00], [0x07], [0x05, 0xc8, 0x00]])
  expect(trainer.controlMode).toBe('erg')
  expect(errors).toHaveLength(2)
})

test('after a drop and reconnect the connect sequence and last command are re-sent', async () => {
  const { fake, trainer, cp } = setup()
  await trainer.connect()
  await trainer.setTargetPower(200)
  const before = cp.writes.length
  const statuses: string[] = []
  trainer.onStatus((s) => statuses.push(s))

  fake.simulateDisconnect()
  expect(trainer.status).toBe('reconnecting')
  await vi.advanceTimersByTimeAsync(1000)

  expect(statuses).toEqual(['reconnecting', 'connected'])
  expect(cp.writes.slice(before)).toEqual([[0x00], [0x07], [0x05, 0xc8, 0x00]])
  expect(trainer.controlMode).toBe('erg')
  expect(fake.gatt.connected).toBe(true)

  // Notifications work again, with a single listener (no duplicates from the first connect).
  const readings: SensorReading[] = []
  trainer.onReading((r) => readings.push(r))
  const ibd = fake.ch(FTMS_SERVICE, INDOOR_BIKE_DATA)
  ibd.notify([0x44, 0x00, 0xf6, 0x09, 0xb4, 0x00, 0xfa, 0x00])
  expect(readings).toHaveLength(1)
  expect(ibd.listenerCount()).toBe(1)
})

test('a command set while reconnecting is sent once control is re-established', async () => {
  const { fake, trainer, cp } = setup()
  await trainer.connect()
  fake.simulateDisconnect()
  await trainer.setSimulation(5)
  expect(cp.writes).toEqual([[0x00], [0x07]])
  await vi.advanceTimersByTimeAsync(1000)
  expect(cp.writes.slice(2)).toEqual([[0x00], [0x07], Array.from(encodeSetSimulation({ gradePercent: 5 }))])
})

test('disconnect() does not trigger a reconnect', async () => {
  const { fake, trainer } = setup()
  await trainer.connect()
  await trainer.disconnect()
  expect(trainer.status).toBe('disconnected')
  await vi.advanceTimersByTimeAsync(60000)
  expect(fake.gatt.connectCount).toBe(1)
  expect(trainer.status).toBe('disconnected')
})

test('rejected Start/Resume is logged, raises no control error, and the stored command is re-sent', async () => {
  const { log, trainer, cp } = setup(0x01, 0x04)
  const errors: ControlPointError[] = []
  trainer.onControlError((e) => errors.push(e))
  await trainer.setTargetPower(200) // stored before control is established
  await trainer.connect()
  expect(errors).toEqual([])
  expect(trainer.status).toBe('connected')
  expect(cp.writes).toEqual([[0x00], [0x07], [0x05, 0xc8, 0x00]])
  expect(trainer.controlMode).toBe('erg')
  expect(log.entries().some((e) => e.decoded?.includes('start/resume rejected (failed)'))).toBe(true)
})

test('disconnect removes the gattserverdisconnected listener; connect re-adds it', async () => {
  const { fake, trainer } = setup()
  const add = vi.spyOn(fake, 'addEventListener')
  const remove = vi.spyOn(fake, 'removeEventListener')
  await trainer.connect()
  await trainer.disconnect()
  expect(remove).toHaveBeenCalledWith('gattserverdisconnected', add.mock.calls[0][1])
  await trainer.connect()
  expect(add).toHaveBeenCalledTimes(2)
})
