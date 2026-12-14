import type { TrainerDevice } from '../devices/types'
import type { Route } from '../route/types'
import type { Settings } from '../storage/settings'
import type { RideMode } from '../state/metrics'
import type { TimelineStep } from '../workout/timeline'
import type { Workout } from '../workout/types'
import type { RideState } from './rideEngine'

export interface ProgramTick {
  nowMs: number
  /** Seconds since the previous tick (unclamped; programs decide how much to trust it). */
  dtS: number
  state: RideState
  trainer: TrainerDevice | null
  /** Rider power as the session sees it (workout mode: the trainer's own power). */
  trainerPowerW: number | null
  settings: Settings
}

export interface WorkoutSnapshot {
  workout: Workout
  timeline: TimelineStep[]
  totalS: number
  /** Workout clock: holds on pause and while the trainer is missing. */
  clockS: number
  step: TimelineStep | null
  next: TimelineStep | null
  stepLeftS: number
  /** null on free steps. */
  targetW: number | null
  /** 100 by default. */
  intensityPct: number
  /** FTP captured at ride start. */
  ftpW: number
  /** Actual power per workout second (NaN = no data); the same array is mutated, only the first traceLen entries are valid. */
  trace: Float32Array
  traceLen: number
  waitingForTrainer: boolean
}

export type ProgramSnapshot =
  | { mode: 'route'; trainerGradePct: number | null; hasTrainer: boolean }
  | { mode: 'workout'; hasTrainer: boolean; workout: WorkoutSnapshot }

/** What differs between ride kinds: the road, what drives the trainer, and when the ride ends. */
export interface RideProgram {
  readonly mode: RideMode
  readonly road: Route
  /** Reaching the end of the road holds the rider there instead of finishing the ride. */
  readonly holdAtEnd: boolean
  start(t: ProgramTick): Promise<void>
  /** Drives the trainer. */
  tick(t: ProgramTick): void
  pause(): Promise<void>
  resume(t: ProgramTick): void
  finished(state: RideState): boolean
  release(): Promise<void>
  snapshotPart(): ProgramSnapshot
}
