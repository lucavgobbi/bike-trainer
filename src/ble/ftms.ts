import { ByteReader } from '../util/bytes'

export interface IndoorBikeData {
  speedKmh?: number
  cadence?: number
  totalDistanceM?: number
  resistance?: number
  power?: number
  heartRate?: number
  elapsedS?: number
}

// Indoor Bike Data (0x2AD2): flags u16 LE, then fields in this order:
//  bit0 "More Data": when 0, Instantaneous Speed u16 (0.01 km/h) is present
//  bit1 Avg Speed u16 | bit2 Inst. Cadence u16 (0.5 rpm) | bit3 Avg Cadence u16
//  bit4 Total Distance u24 (m) | bit5 Resistance s16 | bit6 Inst. Power s16 (W)
//  bit7 Avg Power s16 | bit8 Expended Energy (u16 + u16 + u8) | bit9 Heart Rate u8
//  bit10 MET u8 | bit11 Elapsed Time u16 (s) | bit12 Remaining Time u16
export function parseIndoorBikeData(view: DataView): IndoorBikeData {
  const r = new ByteReader(view)
  const flags = r.u16()
  const out: IndoorBikeData = {}
  if (!(flags & 0x0001)) out.speedKmh = r.u16() / 100
  if (flags & 0x0002) r.skip(2)
  if (flags & 0x0004) out.cadence = r.u16() / 2
  if (flags & 0x0008) r.skip(2)
  if (flags & 0x0010) out.totalDistanceM = r.u24()
  if (flags & 0x0020) out.resistance = r.s16()
  if (flags & 0x0040) out.power = r.s16()
  if (flags & 0x0080) r.skip(2)
  if (flags & 0x0100) r.skip(5)
  if (flags & 0x0200) out.heartRate = r.u8()
  if (flags & 0x0400) r.skip(1)
  if (flags & 0x0800) out.elapsedS = r.u16()
  return out
}

export interface FtmsFeatures {
  cadenceSupported: boolean
  powerMeasurementSupported: boolean
  ergSupported: boolean
  simSupported: boolean
}

// FTMS Feature (0x2ACC): two u32 LE.
//  machine features: bit1 cadence, bit14 power measurement
//  target-setting features: bit3 power target (ERG), bit13 indoor bike simulation (SIM)
export function parseFtmsFeature(view: DataView): FtmsFeatures {
  const r = new ByteReader(view)
  const machine = r.u32()
  const target = r.u32()
  return {
    cadenceSupported: !!(machine & (1 << 1)),
    powerMeasurementSupported: !!(machine & (1 << 14)),
    ergSupported: !!(target & (1 << 3)),
    simSupported: !!(target & (1 << 13)),
  }
}

export interface PowerRange {
  min: number
  max: number
  increment: number
}

// Supported Power Range (0x2AD8): min s16 (W), max s16 (W), increment u16 (W).
export function parseSupportedPowerRange(view: DataView): PowerRange {
  const r = new ByteReader(view)
  return { min: r.s16(), max: r.s16(), increment: r.u16() }
}

export const OP = {
  requestControl: 0x00,
  setTargetPower: 0x05,
  startOrResume: 0x07,
  setSimulation: 0x11,
} as const

export function encodeRequestControl(): Uint8Array {
  return new Uint8Array([OP.requestControl])
}

export function encodeStartOrResume(): Uint8Array {
  return new Uint8Array([OP.startOrResume])
}

// Set Target Power (0x05): s16 LE watts.
export function encodeSetTargetPower(watts: number): Uint8Array {
  const out = new Uint8Array(3)
  out[0] = OP.setTargetPower
  new DataView(out.buffer).setInt16(1, Math.round(watts), true)
  return out
}

// Set Indoor Bike Simulation (0x11): wind s16 (0.001 m/s), grade s16 (0.01 %),
// crr u8 (0.0001), cw u8 (0.01 kg/m).
export function encodeSetSimulation(p: {
  gradePercent: number
  windSpeedMs?: number
  crr?: number
  cw?: number
}): Uint8Array {
  const out = new Uint8Array(7)
  const v = new DataView(out.buffer)
  out[0] = OP.setSimulation
  v.setInt16(1, Math.round((p.windSpeedMs ?? 0) * 1000), true)
  v.setInt16(3, Math.round(p.gradePercent * 100), true)
  v.setUint8(5, Math.round((p.crr ?? 0.004) * 10000))
  v.setUint8(6, Math.round((p.cw ?? 0.51) * 100))
  return out
}

export type ControlResult =
  | 'success'
  | 'notSupported'
  | 'invalidParameter'
  | 'failed'
  | 'controlNotPermitted'
  | 'unknown'

export interface ControlPointResponse {
  requestOpCode: number
  result: ControlResult
}

const RESULTS: Record<number, ControlResult> = {
  0x01: 'success',
  0x02: 'notSupported',
  0x03: 'invalidParameter',
  0x04: 'failed',
  0x05: 'controlNotPermitted',
}

// Control Point response (indication): [0x80, requestOpCode, resultCode].
export function parseControlPointResponse(view: DataView): ControlPointResponse | null {
  if (view.byteLength < 3 || view.getUint8(0) !== 0x80) return null
  return {
    requestOpCode: view.getUint8(1),
    result: RESULTS[view.getUint8(2)] ?? 'unknown',
  }
}
