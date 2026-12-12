/** Web Bluetooth needs a Chromium browser and a secure context (HTTPS or localhost). */
export function isWebBluetoothAvailable(): boolean {
  return typeof navigator !== 'undefined' && !!navigator.bluetooth && window.isSecureContext
}
