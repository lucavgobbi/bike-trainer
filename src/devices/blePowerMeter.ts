import type { ByteLog } from '../ble/byteLog'
import { CadenceCalculator, parseCyclingPowerMeasurement } from '../ble/cyclingPower'
import { CYCLING_POWER_MEASUREMENT, CYCLING_POWER_SERVICE } from '../ble/uuids'
import { BleDevice } from './bleDevice'
import type { Device, SensorReading } from './types'

export class BlePowerMeter extends BleDevice implements Device {
  readonly kind = 'powerMeter' as const

  protected override async setup(server: BluetoothRemoteGATTServer): Promise<void> {
    const service = await server.getPrimaryService(CYCLING_POWER_SERVICE)
    // Fresh counters per connection: crank values restart after a reconnect.
    const cadence = new CadenceCalculator()
    await this.subscribe(service, CYCLING_POWER_MEASUREMENT, (v) => {
      const m = parseCyclingPowerMeasurement(v)
      const reading: SensorReading = { power: m.power }
      let text = `power ${m.power} W`
      const rpm = m.crank ? cadence.update(m.crank, Date.now()) : null
      if (rpm !== null) {
        reading.cadence = rpm
        text += `, cadence ${rpm} rpm`
      }
      this.readings.emit(reading)
      return text
    })
  }
}

/** Opens Chrome's device picker; call from a click handler. Returns the device unconnected. */
export async function requestBlePowerMeter(log: ByteLog): Promise<Device> {
  const device = await navigator.bluetooth.requestDevice({
    filters: [{ services: [CYCLING_POWER_SERVICE] }],
  })
  return new BlePowerMeter(device, log)
}
