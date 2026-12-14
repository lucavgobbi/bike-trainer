import type { TrainerDevice } from '../devices/types'
import { GradeSender } from './gradeSender'

/** Largest rise per second; also the size of one rise step, since rises are sent at most once per second. */
export const ERG_MAX_RISE_W_PER_S = 50
export const ERG_SEND_INTERVAL_MS = 1000
/** Easy-spin target: used when pausing and as the ramp start when the trainer's own power is unknown. */
export const ERG_EASY_W = 50
export const ERG_MAX_W = 1500

/**
 * Feeds ERG targets to the trainer gently: clamped to 0–ERG_MAX_W, rounded to 1 W, rises limited to
 * ERG_MAX_RISE_W_PER_S with at most one rise write per ERG_SEND_INTERVAL_MS and one rise in flight.
 * Falls are sent at once. Releasing goes back to SIM at 0 % grade.
 */
export class ErgSender {
  private readonly trainer: TrainerDevice
  private readonly grade: GradeSender
  /** Where the next rise starts: the last power we asked for, or the rebase point. */
  private level: number = ERG_EASY_W
  private lastAcceptedW: number | null = null
  private lastSendAt: number | null = null
  private inFlight: Promise<boolean> | null = null

  constructor(trainer: TrainerDevice) {
    this.trainer = trainer
    this.grade = new GradeSender(trainer)
  }

  /** The last power the trainer accepted; null until a write succeeded. */
  get lastSentW(): number | null {
    return this.lastAcceptedW
  }

  /** Set where the next rise starts from (current trainer power, else ERG_EASY_W). */
  rebase(fromW: number | null): void {
    this.level = fromW !== null && Number.isFinite(fromW) ? Math.min(ERG_MAX_W, Math.max(0, Math.round(fromW))) : ERG_EASY_W
  }

  update(targetW: number, nowMs: number): void {
    if (!Number.isFinite(targetW) || this.trainer.status !== 'connected') return
    const target = Math.min(ERG_MAX_W, Math.max(0, Math.round(targetW)))
    if (target === this.level) return
    if (target < this.level) {
      this.send(target, nowMs) // falls go out at once
      return
    }
    if (this.inFlight) return
    if (this.lastSendAt !== null && nowMs - this.lastSendAt < ERG_SEND_INTERVAL_MS) return
    this.send(Math.min(target, this.level + ERG_MAX_RISE_W_PER_S), nowMs)
  }

  /** SIM 0 % for a free-ride step; the next update ramps up from the rebase point. */
  async free(): Promise<void> {
    await this.grade.release()
  }

  /** SIM 0 % at the end of the ride. */
  async release(): Promise<void> {
    await this.grade.release()
  }

  /** One write; never rejects. The level moves right away (so the rate limit holds) and is restored on failure. */
  private send(w: number, nowMs: number): void {
    const previous = this.level
    this.level = w
    this.lastSendAt = nowMs
    const p = (async () => {
      try {
        await this.trainer.setTargetPower(w)
        this.lastAcceptedW = w
        return true
      } catch {
        // The error already reaches the store via onControlError; retry after the interval.
        if (this.level === w) this.level = previous
        return false
      }
    })()
    this.inFlight = p
    void p.then(() => {
      if (this.inFlight === p) this.inFlight = null
    })
  }
}
