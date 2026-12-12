import { create } from 'zustand'
import { ByteLog } from '../ble/byteLog'
import type { ControlPointError } from '../ble/controlPointQueue'
import type { ConnectionStatus, Device, DeviceKind, TrainerDevice } from '../devices/types'
import type { LatestReading, RideMode } from './metrics'

export interface LiveState {
  devices: Partial<Record<DeviceKind, Device>>
  status: Partial<Record<DeviceKind, ConnectionStatus>>
  latest: Partial<Record<DeviceKind, LatestReading>>
  preferredPowerSource: 'powerMeter' | 'trainer'
  byteLog: ByteLog
  /** Message of the last trainer control error (Request Control rejection or a failed command). */
  lastControlError: string | null
  /** Raw FTMS result of that error, so the UI can special-case 'controlNotPermitted'. */
  lastControlErrorResult: ControlPointError['result'] | null
  attach(device: Device): void
  detach(kind: DeviceKind): void
  setPreferredPowerSource(s: 'powerMeter' | 'trainer'): void
  clearControlError(): void
}

/** Unsubscribe functions for each attached device's listeners. */
const subscriptions = new Map<DeviceKind, () => void>()

function isTrainer(d: Device): d is TrainerDevice {
  return d.kind === 'trainer' && 'onControlError' in d
}

function release(kind: DeviceKind, device: Device | undefined): void {
  subscriptions.get(kind)?.()
  subscriptions.delete(kind)
  device?.disconnect().catch(() => {})
}

export const useLiveStore = create<LiveState>()((set, get) => ({
  devices: {},
  status: {},
  latest: {},
  preferredPowerSource: 'powerMeter',
  byteLog: new ByteLog(),
  lastControlError: null,
  lastControlErrorResult: null,

  attach(device) {
    const kind = device.kind
    // Replace: stop listening to the old device first so it can't write into the store.
    release(kind, get().devices[kind])

    const offs = [
      device.onStatus((s) => set((st) => ({ status: { ...st.status, [kind]: s } }))),
      device.onReading((reading) =>
        set((st) => ({ latest: { ...st.latest, [kind]: { reading, at: Date.now() } } })),
      ),
    ]
    if (isTrainer(device)) {
      offs.push(
        device.onControlError((e) =>
          set({ lastControlError: e.message, lastControlErrorResult: e.result }),
        ),
      )
    }
    subscriptions.set(kind, () => offs.forEach((off) => off()))

    set((st) => {
      const latest = { ...st.latest }
      delete latest[kind]
      return {
        ...(kind === 'trainer' ? { lastControlError: null, lastControlErrorResult: null } : {}),
        devices: { ...st.devices, [kind]: device },
        status: { ...st.status, [kind]: device.status },
        latest,
      }
    })
  },

  detach(kind) {
    release(kind, get().devices[kind])
    set((st) => {
      const devices = { ...st.devices }
      const status = { ...st.status }
      const latest = { ...st.latest }
      delete devices[kind]
      delete status[kind]
      delete latest[kind]
      return {
        ...(kind === 'trainer' ? { lastControlError: null, lastControlErrorResult: null } : {}),
        devices,
        status,
        latest,
      }
    })
  },

  setPreferredPowerSource(s) {
    set({ preferredPowerSource: s })
  },

  clearControlError() {
    set({ lastControlError: null, lastControlErrorResult: null })
  },
}))

/** M1: ERG on the trainer means a workout; anything else is a route. */
export function selectRideMode(s: LiveState): RideMode {
  const trainer = s.devices.trainer
  return trainer && isTrainer(trainer) && trainer.controlMode === 'erg' ? 'workout' : 'route'
}

export function selectTrainer(s: LiveState): TrainerDevice | null {
  const trainer = s.devices.trainer
  return trainer && isTrainer(trainer) ? trainer : null
}
