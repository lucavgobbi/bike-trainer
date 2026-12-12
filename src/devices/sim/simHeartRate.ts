import type { Device, SensorReading } from '../types'
import { SimDevice } from './simDevice'
import { simRider } from './simRider'

export class SimHeartRate extends SimDevice implements Device {
  readonly kind = 'heartRate' as const
  readonly name = 'Sim HR'

  private hr = 90

  protected tick(): SensorReading {
    const target = Math.min(190, 90 + 0.3 * simRider.getState().power)
    this.hr += (target - this.hr) * 0.1
    return { heartRate: Math.round(this.hr) }
  }
}
