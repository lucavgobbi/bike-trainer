import { ByteReader } from '../util/bytes'

export interface CrankData {
  revs: number
  eventTime: number
}

export interface CyclingPowerMeasurement {
  power: number
  crank?: CrankData
}

// Cycling Power Measurement (0x2A63): flags u16, instantaneous power s16 (W), then in order:
//  bit0 pedal balance u8 | bit2 accumulated torque u16
//  bit4 wheel revs u32 + wheel event time u16
//  bit5 crank revs u16 + crank event time u16 (1/1024 s)
// Later fields (bits 6–11) aren't needed, so parsing stops after crank.
export function parseCyclingPowerMeasurement(view: DataView): CyclingPowerMeasurement {
  const r = new ByteReader(view)
  const flags = r.u16()
  const out: CyclingPowerMeasurement = { power: r.s16() }
  if (flags & 0x0001) r.skip(1)
  if (flags & 0x0004) r.skip(2)
  if (flags & 0x0010) r.skip(6)
  if (flags & 0x0020) out.crank = { revs: r.u16(), eventTime: r.u16() }
  return out
}

const ROLLOVER = 65536
const STOPPED_AFTER_MS = 2000

/** Turns successive crank revolution counters into rpm, handling rollover and coasting. */
export class CadenceCalculator {
  private last: CrankData | null = null
  private lastEventAtMs = 0
  private cadence = 0

  update(crank: CrankData, nowMs: number): number | null {
    if (!this.last) {
      this.last = crank
      this.lastEventAtMs = nowMs
      return null
    }
    if (crank.eventTime !== this.last.eventTime) {
      const dRevs = (crank.revs - this.last.revs + ROLLOVER) % ROLLOVER
      const dTime = (crank.eventTime - this.last.eventTime + ROLLOVER) % ROLLOVER
      this.cadence = Math.round((dRevs / (dTime / 1024)) * 60)
      this.last = crank
      this.lastEventAtMs = nowMs
      return this.cadence
    }
    if (nowMs - this.lastEventAtMs >= STOPPED_AFTER_MS) this.cadence = 0
    return this.cadence
  }
}
