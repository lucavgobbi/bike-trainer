import type { ConnectionStatus } from '../../ble/reconnector'
import { Emitter } from '../../util/emitter'
import type { DeviceKind, SensorReading } from '../types'

export const SIM_TICK_MS = 1000
export const SIM_DROPOUT_MS = 2000

/** Shared behaviour of the simulators: a 1 s tick while connected, and a demo dropout. */
export abstract class SimDevice {
  abstract readonly kind: DeviceKind
  abstract readonly name: string
  readonly simulated = true
  status: ConnectionStatus = 'disconnected'

  private readonly statusEmitter = new Emitter<ConnectionStatus>()
  private readonly readings = new Emitter<SensorReading>()
  private tickTimer: ReturnType<typeof setInterval> | null = null
  private dropTimer: ReturnType<typeof setTimeout> | null = null

  /** Produce this tick's reading. */
  protected abstract tick(): SensorReading

  async connect(): Promise<void> {
    this.setStatus('connected')
    this.startTicking()
  }

  async disconnect(): Promise<void> {
    this.stopAll()
    this.setStatus('disconnected')
  }

  onStatus(cb: (s: ConnectionStatus) => void): () => void {
    return this.statusEmitter.on(cb)
  }

  onReading(cb: (r: SensorReading) => void): () => void {
    return this.readings.on(cb)
  }

  /** Demo a dropout: reconnecting, silent for 2 s, then connected again. */
  disconnectForTest(): void {
    if (this.status !== 'connected') return
    this.stopAll()
    this.setStatus('reconnecting')
    this.dropTimer = setTimeout(() => {
      this.dropTimer = null
      this.setStatus('connected')
      this.startTicking()
    }, SIM_DROPOUT_MS)
  }

  private startTicking(): void {
    this.tickTimer = setInterval(() => this.readings.emit(this.tick()), SIM_TICK_MS)
  }

  private stopAll(): void {
    if (this.tickTimer) clearInterval(this.tickTimer)
    if (this.dropTimer) clearTimeout(this.dropTimer)
    this.tickTimer = null
    this.dropTimer = null
  }

  private setStatus(s: ConnectionStatus): void {
    if (this.status === s) return
    this.status = s
    this.statusEmitter.emit(s)
  }
}
