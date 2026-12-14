import type { TrainerDevice } from '../devices/types'
import type { Route } from '../route/types'
import { GradeSender } from './gradeSender'
import type { ProgramSnapshot, ProgramTick, RideProgram } from './program'
import type { RideState } from './rideEngine'

/** SIM ride: the route grade (scaled by difficulty) goes to the trainer; ends at the end of the route. */
export class RouteProgram implements RideProgram {
  readonly mode = 'route'
  readonly holdAtEnd = false
  readonly road: Route
  private sender: GradeSender | null = null
  private senderTrainer: TrainerDevice | null = null

  constructor(road: Route) {
    this.road = road
  }

  async start(t: ProgramTick): Promise<void> {
    // syncTrainer owns the 0% baseline. begin() never rejects; a false result (trainer not ready)
    // is retried by update().
    await this.syncTrainer(t)
  }

  tick(t: ProgramTick): void {
    void this.syncTrainer(t)
    this.sender?.update(t.state.gradePct, t.settings.trainerDifficultyPct, t.nowMs)
  }

  async pause(): Promise<void> {
    // No resistance while stopped; the sender's normal rate limit ramps back after resume.
    await this.sender?.release()
  }

  resume(): void {}

  finished(state: RideState): boolean {
    return state.finished
  }

  async release(): Promise<void> {
    await this.sender?.release() // grade back to 0%
  }

  snapshotPart(): ProgramSnapshot {
    return { mode: 'route', trainerGradePct: this.sender?.lastSentPct ?? null, hasTrainer: this.sender !== null }
  }

  /** A sender for the trainer that is attached now; none when there is no usable trainer. */
  private syncTrainer(t: ProgramTick): Promise<boolean> | null {
    if (t.trainer === this.senderTrainer) return null
    this.senderTrainer = t.trainer
    this.sender = t.trainer ? new GradeSender(t.trainer) : null
    return this.sender ? this.sender.begin(t.nowMs) : null
  }
}
