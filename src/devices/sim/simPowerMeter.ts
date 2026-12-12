import type { Device, SensorReading } from '../types'
import { SimDevice } from './simDevice'
import { simRider } from './simRider'

export class SimPowerMeter extends SimDevice implements Device {
  readonly kind = 'powerMeter' as const
  readonly name = 'Sim Power Meter'

  protected tick(): SensorReading {
    const r = simRider.getState()
    return { power: Math.round(r.power * (1 + r.powerMeterOffsetPct / 100)), cadence: r.cadence }
  }
}
