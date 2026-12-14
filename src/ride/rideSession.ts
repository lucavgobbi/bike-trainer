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
  /** Who paused the ride; null unless `status` is 'paused'. */
  pausedBy: 'user' | 'auto' | null
  /** Workout mode only. */
  workout?: WorkoutSnapshot
}

/** A route ride auto-pauses after this long without pedalling. */
export const AUTO_PAUSE_AFTER_MS = 3000

export interface RideSessionDeps {
  program: RideProgram
  getSettings(): Settings
  /** Rider power for physics; null = no fresh source (the rider coasts). */
  getPowerW(): number | null
  getTrainer(): TrainerDevice | null
  now(): number
  onSnapshot(s: RideSnapshot): void
  /** True while the rider is pedalling (fresh cadence or power above 0). Needed for auto-pause. */
  getPedalling?(): boolean
  /** Route rides only: pause after 3 s without pedalling, resume when it returns. Read on every tick. */
  autoPause?: boolean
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
  private pausedBy: RideSnapshot['pausedBy'] = null
  /** When the rider last stopped pedalling; null while pedalling. */
  private idleSince: number | null = null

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
    if (this.status === 'paused' && this.pausedBy === 'auto') {
      // Pressing pause during an auto-pause makes it the rider's own pause: pedalling no longer resumes it.
      this.pausedBy = 'user'
      this.publish()
      return
    }
    this.pauseBy('user')
  }

  private pauseBy(by: 'user' | 'auto'): void {
    if (this.status !== 'riding') return
    this.status = 'paused'
    this.pausedBy = by
    this.idleSince = null
    this.engine.pause()
    void this.program.pause().then(() => this.publish())
    this.publish()
  }

  resume(): void {
    if (this.status !== 'paused') return
    this.status = 'riding'
    this.pausedBy = null
    this.idleSince = null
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

  /** Whether auto-pause applies to this ride right now: route rides only, and only when the setting is on. */
  private autoPauseOn(): boolean {
    return this.deps.autoPause === true && this.program.mode === 'route' && this.deps.getPedalling !== undefined
  }

  private tick(): void {
    if (this.status === 'paused' && this.pausedBy === 'auto') {
      if (!this.autoPauseOn() || this.deps.getPedalling?.()) this.resume()
      return
    }
    if (this.status !== 'riding') return
    if (this.autoPauseOn()) {
      const t = this.deps.now()
      if (this.deps.getPedalling?.()) this.idleSince = null
      else {
        this.idleSince ??= t
        if (t - this.idleSince >= AUTO_PAUSE_AFTER_MS) {
          this.pauseBy('auto')
          return
        }
      }
    }
    const now = this.deps.now()
    const dt = (now - this.last) / 1000
    this.last = now
    const s = this.deps.getSettings()
    this.powerW = this.deps.getPowerW()
    this.engine.step(dt, this.powerW, { totalMassKg: s.riderKg + s.bikeKg })
    this.program.tick(this.makeTick(dt))
    if (this.program.finished(this.engine.state)) {
      // Observers must see the tick that crossed the last second before the ride is marked finished.
      this.publish()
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
      pausedBy: this.status === 'paused' ? this.pausedBy : null,
      ...(part.mode === 'workout' ? { workout: part.workout } : {}),
    })
  }
}
