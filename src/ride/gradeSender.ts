import { clampGrade } from '../ble/safety'
import type { TrainerDevice } from '../devices/types'

export const SEND_INTERVAL_MS = 1000
/** Don't bother the trainer for changes smaller than this. */
export const MIN_CHANGE_PCT = 0.3
/** Largest change per send; with one send per second this is the slew rate (%/s). */
export const MAX_STEP_PCT = 2

const round1 = (x: number) => Math.round(x * 10) / 10

/**
 * Feeds the route grade to the trainer gently: scaled by difficulty, clamped to the safe range,
 * moved at most MAX_STEP_PCT per send, at most one send per SEND_INTERVAL_MS, one write in flight.
 */
export class GradeSender {
  private readonly trainer: TrainerDevice
  private lastSent: number | null = null
  private lastAttemptAt: number | null = null
  private inFlight: Promise<boolean> | null = null

  constructor(trainer: TrainerDevice) {
    this.trainer = trainer
  }

  /** The last grade the trainer accepted; null until the baseline succeeded. */
  get lastSentPct(): number | null {
    return this.lastSent
  }

  /** Baseline: send 0% (puts the trainer in SIM mode and lets a steep start ease in). */
  begin(nowMs: number): Promise<boolean> {
    if (this.inFlight) return this.inFlight // one write at a time: share the pending one
    if (this.trainer.status !== 'connected') return Promise.resolve(false)
    return this.send(0, nowMs)
  }

  update(routeGradePct: number, difficultyPct: number, nowMs: number): void {
    if (this.trainer.status !== 'connected' || this.inFlight) return
    if (this.lastAttemptAt !== null && nowMs - this.lastAttemptAt < SEND_INTERVAL_MS) return

    // No baseline yet: only retry that, ignore the route grade.
    if (this.lastSent === null) {
      void this.send(0, nowMs)
      return
    }

    const scaled = (routeGradePct * difficultyPct) / 100
    const target = clampGrade(Number.isFinite(scaled) ? scaled : 0)
    const step = Math.min(MAX_STEP_PCT, Math.max(-MAX_STEP_PCT, target - this.lastSent))
    const next = round1(this.lastSent + step)
    if (Math.abs(next - this.lastSent) < MIN_CHANGE_PCT) return
    void this.send(next, nowMs)
  }

  /** Send 0% now, ignoring the rate limit (after any in-flight write). */
  async release(): Promise<void> {
    if (this.inFlight) await this.inFlight
    await this.send(0, this.lastAttemptAt ?? 0)
  }

  /** One write; never rejects. Resolves true when the trainer accepted it. */
  private send(grade: number, nowMs: number): Promise<boolean> {
    this.lastAttemptAt = nowMs
    const p = (async () => {
      try {
        await this.trainer.setSimulation(grade)
        this.lastSent = grade
        return true
      } catch {
        // The error already reaches the store via onControlError; retry after the interval.
        return false
      }
    })()
    this.inFlight = p
    void p.then(() => {
      if (this.inFlight === p) this.inFlight = null
    })
    return p
  }
}
