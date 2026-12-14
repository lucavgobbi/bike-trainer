import type { TrainerDevice } from '../devices/types'
import type { Settings } from '../storage/settings'
import type { RideMode } from '../state/metrics'
import type { ProgramTick, RideProgram, WorkoutSnapshot } from './program'
import { RideEngine, type RideState } from './rideEngine'

export const TICK_MS = 250

export type RideStatus = 'idle' | 'riding' | 'paused' | 'finished'

export interface RideSnapshot extends RideState {
  status: RideStatus
  endReason: 'route-end' | 'workout-end' | 'stopped' | null
  powerW: number | null
  mode: RideMode
  /** Route mode: last grade the trainer accepted (after difficulty scaling and slew limiting). */
  trainerGradePct: number | null
  hasTrainer: boolean
  /** Workout mode only. */
  workout?: WorkoutSnapshot
}

export interface RideSessionDeps {
  program: RideProgram
  getSettings(): Settings
  /** Rider power for physics; null = no fresh source (the rider coasts). */
  getPowerW(): number | null
  getTrainer(): TrainerDevice | null
  now(): number
  onSnapshot(s: RideSnapshot): void
}

/** Glue between a timer, the ride engine, the power source and the ride program that drives the trainer. */
export class RideSession {
  private readonly deps: RideSessionDeps
  private readonly program: RideProgram
  private readonly engine: RideEngine
  private timer: ReturnType<typeof setInterval> | null = null
  private status: RideStatus = 'idle'
  private endReason: RideSnapshot['endReason'] = null
  private powerW: number | null = null
  private last = 0

  constructor(deps: RideSessionDeps) {
    this.deps = deps
    this.program = deps.program
    this.engine = new RideEngine(deps.program.road, { holdAtEnd: deps.program.holdAtEnd })
  }

  async start(): Promise<void> {
    if (this.status !== 'idle') return
    this.status = 'riding'
    this.last = this.deps.now()
    const started = this.program.start({ ...this.makeTick(0), trainerPowerW: this.deps.getPowerW() })
    this.timer = setInterval(() => this.tick(), TICK_MS)
    this.publish()
    await started
    this.publish()
  }

  pause(): void {
    if (this.status !== 'riding') return
    this.status = 'paused'
    this.engine.pause()
    void this.program.pause().then(() => this.publish())
    this.publish()
  }

  resume(): void {
    if (this.status !== 'paused') return
    this.status = 'riding'
    this.engine.resume()
    this.last = this.deps.now() // don't count the paused time
    this.program.resume(this.makeTick(0))
    this.publish()
  }

  async stop(): Promise<void> {
    if (this.status === 'idle' || this.status === 'finished') return
    await this.finish('stopped')
  }

  private makeTick(dtS: number): ProgramTick {
    return {
      nowMs: this.deps.now(),
      dtS,
      state: this.engine.state,
      trainer: this.deps.getTrainer(),
      trainerPowerW: this.powerW,
      settings: this.deps.getSettings(),
    }
  }

  private tick(): void {
    if (this.status !== 'riding') return
    const now = this.deps.now()
    const dt = (now - this.last) / 1000
    this.last = now
    const s = this.deps.getSettings()
    this.powerW = this.deps.getPowerW()
    this.engine.step(dt, this.powerW, { totalMassKg: s.riderKg + s.bikeKg })
    this.program.tick(this.makeTick(dt))
    if (this.program.finished(this.engine.state)) {
      void this.finish(this.program.mode === 'workout' ? 'workout-end' : 'route-end')
      return
    }
    this.publish()
  }

  private async finish(reason: 'route-end' | 'workout-end' | 'stopped'): Promise<void> {
    if (this.status === 'finished') return
    this.status = 'finished'
    this.endReason = reason
    if (this.timer) clearInterval(this.timer)
    this.timer = null
    await this.program.release()
    this.publish()
  }

  private publish(): void {
    const part = this.program.snapshotPart()
    this.deps.onSnapshot({
      ...this.engine.state,
      status: this.status,
      endReason: this.endReason,
      powerW: this.powerW,
      mode: part.mode,
      trainerGradePct: part.mode === 'route' ? part.trainerGradePct : null,
      hasTrainer: part.hasTrainer,
      ...(part.mode === 'workout' ? { workout: part.workout } : {}),
    })
  }
}
