import type { ByteLog } from '../ble/byteLog'
import { parseHeartRate } from '../ble/heartRate'
import { HEART_RATE_MEASUREMENT, HEART_RATE_SERVICE } from '../ble/uuids'
import { BleDevice } from './bleDevice'
import type { Device } from './types'

export class BleHeartRate extends BleDevice implements Device {
  readonly kind = 'heartRate' as const

  protected override async setup(server: BluetoothRemoteGATTServer): Promise<void> {
    const service = await server.getPrimaryService(HEART_RATE_SERVICE)
    await this.subscribe(service, HEART_RATE_MEASUREMENT, (v) => {
      const heartRate = parseHeartRate(v)
      this.readings.emit({ heartRate })
      return `heart rate ${heartRate} bpm`
    })
  }
}

/** Opens Chrome's device picker; call from a click handler. Returns the device unconnected. */
export async function requestBleHeartRate(log: ByteLog): Promise<Device> {
  const device = await navigator.bluetooth.requestDevice({
    filters: [{ services: [HEART_RATE_SERVICE] }],
  })
  return new BleHeartRate(device, log)
}
