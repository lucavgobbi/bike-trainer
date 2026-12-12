import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { ControlPointError } from '../ble/controlPointQueue'
import { SimPowerMeter } from '../devices/sim/simPowerMeter'
import { SimHeartRate } from '../devices/sim/simHeartRate'
import { SimTrainer } from '../devices/sim/simTrainer'
import type { SensorReading, TrainerDevice } from '../devices/types'
import { Emitter } from '../util/emitter'
import { selectRideMode, selectTrainer, useLiveStore } from './liveStore'

beforeEach(() => vi.useFakeTimers())
afterEach(async () => {
  for (const kind of ['trainer', 'powerMeter', 'heartRate'] as const) useLiveStore.getState().detach(kind)
  useLiveStore.getState().clearControlError()
  vi.useRealTimers()
})

/** A trainer whose control errors and readings the test can fire. */
class StubTrainer extends SimTrainer {
  readonly errors = new Emitter<ControlPointError>()
  readonly stubReadings = new Emitter<SensorReading>()
  override onControlError(cb: (e: ControlPointError) => void): () => void {
    return this.errors.on(cb)
  }
  override onReading(cb: (r: SensorReading) => void): () => void {
    const a = super.onReading(cb)
    const b = this.stubReadings.on(cb)
    return () => {
      a()
      b()
    }
  }
}

test('attach: readings land in latest with a timestamp, status follows the device', async () => {
  const t = new SimTrainer()
  await t.connect()
  useLiveStore.getState().attach(t)
  expect(useLiveStore.getState().status.trainer).toBe('connected')
  vi.advanceTimersByTime(1000)
  const l = useLiveStore.getState().latest.trainer
  expect(l?.reading.power).toBeDefined()
  expect(l?.at).toBe(Date.now())
  t.disconnectForTest()
  expect(useLiveStore.getState().status.trainer).toBe('reconnecting')
})

test('attaching a second trainer disconnects the first and stops listening to it', async () => {
  const first = new StubTrainer()
  const second = new StubTrainer()
  const disconnect = vi.spyOn(first, 'disconnect')
  useLiveStore.getState().attach(first)
  useLiveStore.getState().attach(second)
  expect(disconnect).toHaveBeenCalledTimes(1)
  expect(useLiveStore.getState().devices.trainer).toBe(second)

  first.stubReadings.emit({ power: 999 })
  first.errors.emit(new ControlPointError(0x00, 'controlNotPermitted'))
  expect(useLiveStore.getState().latest.trainer).toBeUndefined()
  expect(useLiveStore.getState().lastControlError).toBeNull()

  second.stubReadings.emit({ power: 111 })
  expect(useLiveStore.getState().latest.trainer?.reading.power).toBe(111)
})

test('control errors set lastControlError and keep the raw result', () => {
  const t = new StubTrainer()
  useLiveStore.getState().attach(t)
  t.errors.emit(new ControlPointError(0x00, 'controlNotPermitted'))
  const s = useLiveStore.getState()
  expect(s.lastControlError).toContain('controlNotPermitted')
  expect(s.lastControlErrorResult).toBe('controlNotPermitted')
  s.clearControlError()
  expect(useLiveStore.getState().lastControlError).toBeNull()
  expect(useLiveStore.getState().lastControlErrorResult).toBeNull()
})

test('detach disconnects and clears the kind', async () => {
  const hr = new SimHeartRate()
  await hr.connect()
  useLiveStore.getState().attach(hr)
  vi.advanceTimersByTime(1000)
  useLiveStore.getState().detach('heartRate')
  const s = useLiveStore.getState()
  expect(hr.status).toBe('disconnected')
  expect(s.devices.heartRate).toBeUndefined()
  expect(s.latest.heartRate).toBeUndefined()
})

test('preferred power source defaults to the power meter and can be changed', () => {
  expect(useLiveStore.getState().preferredPowerSource).toBe('powerMeter')
  useLiveStore.getState().setPreferredPowerSource('trainer')
  expect(useLiveStore.getState().preferredPowerSource).toBe('trainer')
  useLiveStore.getState().setPreferredPowerSource('powerMeter')
})

test('ride mode follows the trainer control mode', async () => {
  const t: TrainerDevice = new SimTrainer()
  useLiveStore.getState().attach(t)
  expect(selectRideMode(useLiveStore.getState())).toBe('route')
  await t.setTargetPower(200)
  expect(selectRideMode(useLiveStore.getState())).toBe('workout')
  await t.setSimulation(3)
  expect(selectRideMode(useLiveStore.getState())).toBe('route')
})

test('control error is cleared when the trainer is detached or replaced', () => {
  const store = useLiveStore
  const t = new SimTrainer()
  store.getState().attach(t)
  store.setState({ lastControlError: 'x', lastControlErrorResult: 'controlNotPermitted' })
  store.getState().detach('trainer')
  expect(store.getState().lastControlError).toBeNull()
  expect(store.getState().lastControlErrorResult).toBeNull()

  store.getState().attach(new SimTrainer())
  store.setState({ lastControlError: 'x', lastControlErrorResult: 'controlNotPermitted' })
  store.getState().attach(new SimTrainer())
  expect(store.getState().lastControlError).toBeNull()
})

test('selectTrainer returns the attached trainer, null with only a power meter', () => {
  expect(selectTrainer(useLiveStore.getState())).toBeNull()
  useLiveStore.getState().attach(new SimPowerMeter())
  expect(selectTrainer(useLiveStore.getState())).toBeNull()
  const t = new SimTrainer()
  useLiveStore.getState().attach(t)
  expect(selectTrainer(useLiveStore.getState())).toBe(t)
})
