import { isWebBluetoothAvailable } from '../ble/availability'

export default function BrowserNotice() {
  if (isWebBluetoothAvailable()) return null
  return (
    <div className="notice" role="note">
      Bluetooth pairing needs Chrome or Edge on desktop or Android (served over HTTPS or localhost).
      Simulated devices still work.
    </div>
  )
}
