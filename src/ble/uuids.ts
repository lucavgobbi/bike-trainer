// 16-bit Bluetooth SIG assigned numbers (Web Bluetooth accepts them as numbers).
export const FTMS_SERVICE = 0x1826
export const INDOOR_BIKE_DATA = 0x2ad2
export const FTMS_CONTROL_POINT = 0x2ad9
export const FTMS_STATUS = 0x2ada
export const FTMS_FEATURE = 0x2acc
export const SUPPORTED_POWER_RANGE = 0x2ad8
export const CYCLING_POWER_SERVICE = 0x1818
export const CYCLING_POWER_MEASUREMENT = 0x2a63
export const HEART_RATE_SERVICE = 0x180d
export const HEART_RATE_MEASUREMENT = 0x2a37

const NAMES = new Map<number, string>([
  [INDOOR_BIKE_DATA, 'Indoor Bike Data'],
  [FTMS_CONTROL_POINT, 'FTMS Control Point'],
  [FTMS_STATUS, 'FTMS Status'],
  [FTMS_FEATURE, 'FTMS Feature'],
  [SUPPORTED_POWER_RANGE, 'Supported Power Range'],
  [CYCLING_POWER_MEASUREMENT, 'Cycling Power Measurement'],
  [HEART_RATE_MEASUREMENT, 'Heart Rate Measurement'],
])

/** Human-readable characteristic name for the byte log. */
export function characteristicName(uuid: number): string {
  return NAMES.get(uuid) ?? `0x${uuid.toString(16).padStart(4, '0')}`
}
