import type { ControlPointError } from '../ble/controlPointQueue'
import type { PowerRange } from '../ble/ftms'
import type { ConnectionStatus } from '../ble/reconnector'

export type { ConnectionStatus }

export type DeviceKind = 'trainer' | 'powerMeter' | 'heartRate'

export interface SensorReading {
  power?: number
  cadence?: number
  speedKmh?: number
  heartRate?: number
}

export interface Device {
  readonly kind: DeviceKind
  readonly name: string
  readonly simulated: boolean
  readonly status: ConnectionStatus
  connect(): Promise<void>
  disconnect(): Promise<void>
  onStatus(cb: (s: ConnectionStatus) => void): () => void
  onReading(cb: (r: SensorReading) => void): () => void
}

export type ControlMode = 'sim' | 'erg'

export interface TrainerCapabilities {
  sim: boolean
  erg: boolean
  powerRange: PowerRange
}

export interface TrainerDevice extends Device {
  readonly kind: 'trainer'
  readonly capabilities: TrainerCapabilities | null
  readonly controlMode: ControlMode | null
  onControlError(cb: (e: ControlPointError) => void): () => void
  /** Clamps via clampGrade. */
  setSimulation(gradePercent: number): Promise<void>
  /** Clamps via clampTargetPower(capabilities.powerRange). */
  setTargetPower(watts: number): Promise<void>
}
