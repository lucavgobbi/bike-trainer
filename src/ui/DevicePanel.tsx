import { useState } from 'react'
import { isWebBluetoothAvailable } from '../ble/availability'
import { requestBleHeartRate } from '../devices/bleHeartRate'
import { requestBlePowerMeter } from '../devices/blePowerMeter'
import { requestBleTrainer } from '../devices/bleTrainer'
import { SimHeartRate } from '../devices/sim/simHeartRate'
import { SimPowerMeter } from '../devices/sim/simPowerMeter'
import { SimTrainer } from '../devices/sim/simTrainer'
import type { Device, DeviceKind, TrainerDevice } from '../devices/types'
import { useLiveStore } from '../state/liveStore'

const ROWS: { kind: DeviceKind; label: string }[] = [
  { kind: 'trainer', label: 'Trainer' },
  { kind: 'powerMeter', label: 'Power meter' },
  { kind: 'heartRate', label: 'Heart rate' },
]

const STATUS_TEXT = {
  connected: 'Connected',
  connecting: 'Connecting…',
  reconnecting: 'Reconnecting…',
  disconnected: 'Connection lost',
} as const

function makeSim(kind: DeviceKind): Device {
  if (kind === 'trainer') return new SimTrainer()
  if (kind === 'powerMeter') return new SimPowerMeter()
  return new SimHeartRate()
}

function requestBle(kind: DeviceKind): Promise<Device> {
  const log = useLiveStore.getState().byteLog
  if (kind === 'trainer') return requestBleTrainer(log)
  if (kind === 'powerMeter') return requestBlePowerMeter(log)
  return requestBleHeartRate(log)
}

export default function DevicePanel() {
  const devices = useLiveStore((s) => s.devices)
  const status = useLiveStore((s) => s.status)
  const preferred = useLiveStore((s) => s.preferredPowerSource)
  const [errors, setErrors] = useState<Partial<Record<DeviceKind, string>>>({})
  const bluetooth = isWebBluetoothAvailable()

  const setError = (kind: DeviceKind, message: string | null) =>
    setErrors((e) => {
      const next = { ...e }
      if (message === null) delete next[kind]
      else next[kind] = message
      return next
    })

  const connect = (kind: DeviceKind, device: Device) => {
    setError(kind, null)
    useLiveStore.getState().attach(device)
    device.connect().catch((e: unknown) => setError(kind, e instanceof Error ? e.message : String(e)))
  }

  // requestBle* must run synchronously inside the click (user-activation), so no await before it.
  const pair = (kind: DeviceKind) => {
    setError(kind, null)
    requestBle(kind).then(
      (device) => connect(kind, device),
      (e: unknown) => {
        // Closing the picker is not an error worth showing.
        if (e instanceof DOMException && e.name === 'NotFoundError') return
        setError(kind, e instanceof Error ? e.message : String(e))
      },
    )
  }

  const trainer = devices.trainer
  const caps = trainer ? (trainer as Partial<TrainerDevice>).capabilities : null

  return (
    <section aria-label="Devices" className="panel">
      <h2>Devices</h2>
      {ROWS.map(({ kind, label }) => {
        const device = devices[kind]
        const st = status[kind] ?? 'disconnected'
        return (
          <div className="device-row" key={kind} data-kind={kind}>
            <div className="device-main">
              <span className="device-label">{label}</span>
              {device ? (
                <>
                  <span className="device-name">{device.name}</span>
                  <span className={`chip chip-${st}`}>{STATUS_TEXT[st]}</span>
                </>
              ) : (
                <span className="device-name muted">Not connected</span>
              )}
            </div>
            <div className="device-actions">
              {device ? (
                <>
                  <button onClick={() => useLiveStore.getState().detach(kind)}>Disconnect</button>
                  {device.simulated && (
                    <button onClick={() => (device as Device & { disconnectForTest(): void }).disconnectForTest()}>
                      Simulate dropout
                    </button>
                  )}
                </>
              ) : (
                <>
                  <button onClick={() => pair(kind)} disabled={!bluetooth}>Pair</button>
                  <button onClick={() => connect(kind, makeSim(kind))}>Use simulated</button>
                </>
              )}
            </div>
            {kind === 'trainer' && caps && (
              <div className="caps">
                {`SIM ${caps.sim ? '✓' : '✗'} · ERG ${caps.erg ? '✓' : '✗'} · ${caps.powerRange.min}–${caps.powerRange.max} W`}
              </div>
            )}
            {errors[kind] && <div className="row-error">{errors[kind]}</div>}
          </div>
        )
      })}
      {devices.trainer && devices.powerMeter && (
        <div className="pref" role="group" aria-label="Preferred power source">
          <span>Power source:</span>
          {(['powerMeter', 'trainer'] as const).map((src) => (
            <button
              key={src}
              aria-pressed={preferred === src}
              className={preferred === src ? 'on' : ''}
              onClick={() => useLiveStore.getState().setPreferredPowerSource(src)}
            >
              {src === 'powerMeter' ? 'Power meter' : 'Trainer'}
            </button>
          ))}
        </div>
      )}
    </section>
  )
}
