import type { TrainerDevice } from '../devices/types'
import type { Route } from '../route/types'
import { flatten, stepAt, targetPctAt, totalDurationS, type TimelineStep } from '../workout/timeline'
import type { Workout } from '../workout/types'
import { ERG_EASY_W, ErgSender } from './ergSender'
import type { ProgramSnapshot, ProgramTick, RideProgram, WorkoutSnapshot } from './program'
import { MAX_STEP_S } from './rideEngine'

export type { WorkoutSnapshot }

export const INTENSITY_MIN_PCT = 50
export const INTENSITY_MAX_PCT = 150
export const INTENSITY_STEP_PCT = 5

/**
 * ERG ride: the trainer follows the workout targets (× FTP × intensity). The workout clock only runs while
 * riding with a connected trainer, so a dropped trainer never costs the rider workout time.
 */
export class WorkoutProgram implements RideProgram {
  readonly mode = 'workout'
  readonly holdAtEnd = true
  readonly road: Route
  private readonly workout: Workout
  private readonly timeline: TimelineStep[]
  private readonly totalS: number
  private readonly trace: Float32Array
  private traceLen = 0
  private clockS = 0
  private intensityPct = 100
  private ftpW = 0
  private erg: ErgSender | null = null
  private ergTrainer: TrainerDevice | null = null
  private waiting = true
  private inFree = false
  private paused = false
  private lastNowMs = 0

  constructor(workout: Workout, road: Route) {
    this.workout = workout
    this.road = road
    this.timeline = flatten(workout)
    this.totalS = totalDurationS(workout)
    this.trace = new Float32Array(Math.ceil(this.totalS)).fill(NaN)
  }

  /** Clock jumps to the end of the current step. */
  skipStep(): void {
    const step = stepAt(this.timeline, this.clockS)
    if (step) this.clockS = step.endS
  }

  get intensity(): number {
    return this.intensityPct
  }

  /** Clamped to 50–150 %, rounded to 5. */
  setIntensity(pct: number): void {
    if (!Number.isFinite(pct)) return
    const rounded = Math.round(pct / INTENSITY_STEP_PCT) * INTENSITY_STEP_PCT
    this.intensityPct = Math.min(INTENSITY_MAX_PCT, Math.max(INTENSITY_MIN_PCT, rounded))
  }

  async start(t: ProgramTick): Promise<void> {
    this.ftpW = t.settings.ftpW // read once: changing FTP mid-ride must not move the targets
    this.lastNowMs = t.nowMs
    this.syncTrainer(t)
  }

  tick(t: ProgramTick): void {
    this.lastNowMs = t.nowMs
    if (this.paused) return
    this.syncTrainer(t)
    if (this.waiting) return

    this.clockS = Math.min(this.totalS, this.clockS + Math.min(MAX_STEP_S, Math.max(0, t.dtS)))
    this.record(t.trainerPowerW)
    const step = stepAt(this.timeline, this.clockS)
    if (!step || !this.erg) return

    const pct = targetPctAt(step, this.clockS)
    if (pct === null) {
      if (!this.inFree) {
        this.inFree = true
        void this.erg.free()
      }
      return
    }
    if (this.inFree) {
      this.inFree = false
      this.erg.rebase(t.trainerPowerW)
    }
    this.erg.update(this.targetW(pct), t.nowMs)
  }

  async pause(): Promise<void> {
    this.paused = true
    // Easy spin while stopped (a free step is already SIM 0 %).
    if (!this.inFree) this.erg?.update(ERG_EASY_W, this.lastNowMs)
  }

  resume(t: ProgramTick): void {
    this.paused = false
    this.lastNowMs = t.nowMs
    // Ramp from the easy spin pause() sent, not from lastSentW (stale while that write is still in flight)
    // nor from the pre-pause power.
    this.erg?.rebase(ERG_EASY_W)
  }

  finished(): boolean {
    return this.clockS >= this.totalS
  }

  async release(): Promise<void> {
    await this.erg?.release()
  }

  snapshotPart(): ProgramSnapshot {
    const step = stepAt(this.timeline, this.clockS)
    const pct = step ? targetPctAt(step, this.clockS) : null
    const workout: WorkoutSnapshot = {
      workout: this.workout,
      timeline: this.timeline,
      totalS: this.totalS,
      clockS: this.clockS,
      step,
      next: step ? (this.timeline[step.index + 1] ?? null) : null,
      stepLeftS: step ? Math.max(0, step.endS - this.clockS) : 0,
      targetW: pct === null ? null : this.targetW(pct),
      intensityPct: this.intensityPct,
      ftpW: this.ftpW,
      trace: this.trace,
      traceLen: this.traceLen,
      waitingForTrainer: this.waiting,
    }
    return { mode: 'workout', hasTrainer: !this.waiting, workout }
  }

  private targetW(pct: number): number {
    return Math.round((pct * this.ftpW * this.intensityPct) / 10_000)
  }

  /** Track the trainer: a new or returning trainer ramps up from its current power (or 50 W), never jumps. */
  private syncTrainer(t: ProgramTick): void {
    const trainer = t.trainer
    if (trainer === null || trainer.status !== 'connected') {
      this.waiting = true
      return
    }
    if (trainer !== this.ergTrainer) {
      this.ergTrainer = trainer
      this.erg = new ErgSender(trainer)
    }
    if (this.waiting) {
      this.waiting = false
      this.erg?.rebase(t.trainerPowerW)
    }
  }

  /** One value per workout second; seconds skipped over stay NaN. */
  private record(powerW: number | null): void {
    // The second that just elapsed.
    const i = Math.min(this.trace.length - 1, Math.max(0, Math.ceil(this.clockS) - 1))
    if (i < this.traceLen) return
    this.trace[i] = powerW !== null && Number.isFinite(powerW) ? powerW : NaN
    this.traceLen = i + 1
  }
}
