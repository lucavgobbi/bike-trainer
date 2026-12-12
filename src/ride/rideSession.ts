import type { TrainerDevice } from '../devices/types'
import type { Route } from '../route/types'
import type { Settings } from '../storage/settings'
import { GradeSender } from './gradeSender'
import { RideEngine, type RideState } from './rideEngine'

export const TICK_MS = 250

export type RideStatus = 'idle' | 'riding' | 'paused' | 'finished'

export interface RideSnapshot extends RideState {
  status: RideStatus
  endReason: 'route-end' | 'stopped' | null
  powerW: number | null
  /** Last grade the trainer accepted (after difficulty scaling and slew limiting). */
  trainerGradePct: number | null
  hasTrainer: boolean
}

export interface RideSessionDeps {
  route: Route
  getSettings(): Settings
  /** Rider power for physics; null = no fresh source (the rider coasts). */
  getPowerW(): number | null
  getTrainer(): TrainerDevice | null
  now(): number
  onSnapshot(s: RideSnapshot): void
}

/** Glue between a timer, the ride engine, the power source and the trainer. */
export class RideSession {
  private readonly deps: RideSessionDeps
  private readonly engine: RideEngine
  private timer: ReturnType<typeof setInterval> | null = null
  private sender: GradeSender | null = null
  private senderTrainer: TrainerDevice | null = null
  private status: RideStatus = 'idle'
  private endReason: RideSnapshot['endReason'] = null
  private powerW: number | null = null
  private last = 0

  constructor(deps: RideSessionDeps) {
    this.deps = deps
    this.engine = new RideEngine(deps.route)
  }

  async start(): Promise<void> {
    if (this.status !== 'idle') return
    this.status = 'riding'
    this.last = this.deps.now()
    // syncTrainer owns the 0% baseline. begin() never rejects; a false result (trainer not ready)
    // is retried by update().
    const baseline = this.syncTrainer()
    this.timer = setInterval(() => this.tick(), TICK_MS)
    this.publish()
    await baseline
    this.publish()
  }

  pause(): void {
    if (this.status !== 'riding') return
    this.status = 'paused'
    this.engine.pause()
    // No resistance while stopped; resume() ramps back through the sender's normal rate limit.
    const release = this.sender?.release()
    void release?.then(() => this.publish())
    this.publish()
  }

  resume(): void {
    if (this.status !== 'paused') return
    this.status = 'riding'
    this.engine.resume()
    this.last = this.deps.now() // don't count the paused time
    this.publish()
  }

  async stop(): Promise<void> {
    if (this.status === 'idle' || this.status === 'finished') return
    await this.finish('stopped')
  }

  /** A sender for the trainer that is attached now; none when there is no usable trainer. */
  private syncTrainer(): Promise<boolean> | null {
    const t = this.deps.getTrainer()
    if (t === this.senderTrainer) return null
    this.senderTrainer = t
    this.sender = t ? new GradeSender(t) : null
    return this.sender ? this.sender.begin(this.deps.now()) : null
  }

  private tick(): void {
    if (this.status !== 'riding') return
    const now = this.deps.now()
    const dt = (now - this.last) / 1000
    this.last = now
    const s = this.deps.getSettings()
    this.powerW = this.deps.getPowerW()
    this.engine.step(dt, this.powerW, { totalMassKg: s.riderKg + s.bikeKg })
    this.syncTrainer()
    this.sender?.update(this.engine.state.gradePct, s.trainerDifficultyPct, now)
    if (this.engine.state.finished) {
      void this.finish('route-end')
      return
    }
    this.publish()
  }

  private async finish(reason: 'route-end' | 'stopped'): Promise<void> {
    if (this.status === 'finished') return
    this.status = 'finished'
    this.endReason = reason
    if (this.timer) clearInterval(this.timer)
    this.timer = null
    await this.sender?.release() // grade back to 0%
    this.publish()
  }

  private publish(): void {
    this.deps.onSnapshot({
      ...this.engine.state,
      status: this.status,
      endReason: this.endReason,
      powerW: this.powerW,
      trainerGradePct: this.sender?.lastSentPct ?? null,
      hasTrainer: this.sender !== null,
    })
  }
}
