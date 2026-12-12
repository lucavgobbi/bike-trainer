import type { ControlPointError } from '../../ble/controlPointQueue'
import { clampGrade, clampTargetPower } from '../../ble/safety'
import { Emitter } from '../../util/emitter'
import type { ControlMode, SensorReading, TrainerCapabilities, TrainerDevice } from '../types'
import { SimDevice } from './simDevice'
import { simRider } from './simRider'

const RANGE = { min: 0, max: 1500, increment: 1 }

export class SimTrainer extends SimDevice implements TrainerDevice {
  readonly kind = 'trainer' as const
  readonly name = 'Sim Trainer'
  readonly capabilities: TrainerCapabilities = { sim: true, erg: true, powerRange: RANGE }
  controlMode: ControlMode | null = null
  /** Last simulated grade (clamped); not used by the M1 power model. */
  gradePercent = 0

  private targetPower = 0
  private ergPower: number | null = null
  private readonly controlErrors = new Emitter<ControlPointError>()

  onControlError(cb: (e: ControlPointError) => void): () => void {
    return this.controlErrors.on(cb)
  }

  async setSimulation(gradePercent: number): Promise<void> {
    this.gradePercent = clampGrade(gradePercent)
    this.controlMode = 'sim'
    this.ergPower = null
  }

  async setTargetPower(watts: number): Promise<void> {
    this.targetPower = clampTargetPower(watts, RANGE)
    this.controlMode = 'erg'
  }

  protected tick(): SensorReading {
    const rider = simRider.getState()
    let power = rider.power
    if (this.controlMode === 'erg') {
      // Move 50% of the way to the target each tick, starting from the rider's power.
      const from = this.ergPower ?? rider.power
      power = from + (this.targetPower - from) * 0.5
      this.ergPower = power
    }
    power = Math.round(power)
    // Plausible, increasing in power (milestone 2 replaces displayed speed with physics).
    const speedKmh = Math.round(3.5 * Math.cbrt(Math.max(0, power)) * 10) / 10
    return { power, cadence: rider.cadence, speedKmh }
  }
}
