import { ByteReader } from '../util/bytes'

// Heart Rate Measurement (0x2A37): flags u8; bit0 = 1 → value is u16, else u8.
// Remaining optional fields (energy, RR intervals) aren't needed.
export function parseHeartRate(view: DataView): number {
  const r = new ByteReader(view)
  const flags = r.u8()
  return flags & 0x01 ? r.u16() : r.u8()
}
