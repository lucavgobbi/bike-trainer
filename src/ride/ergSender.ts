import type { TrainerDevice } from '../devices/types'
import { GradeSender } from './gradeSender'

/** Largest rise per second; also the size of one rise step, since rises are sent at most once per second. */
export const ERG_MAX_RISE_W_PER_S = 50
export const ERG_SEND_INTERVAL_MS = 1000
/** Easy-spin target: used when pausing and as the ramp start when the trainer's own power is unknown. */
export const ERG_EASY_W = 50
export const ERG_MAX_W = 1500

const clampW = (w: number) => Math.min(ERG_MAX_W, Math.max(0, Math.round(w)))

/**
 * Feeds ERG targets to the trainer gently: clamped to 0–ERG_MAX_W, rounded to 1 W, rises limited to
 * ERG_MAX_RISE_W_PER_S with at most one rise write per ERG_SEND_INTERVAL_MS. Falls are sent at once.
 * Writes never overlap (they run one after another), and a retry after a failed write waits the interval.
 * Until a write has succeeded after a rebase/free/release the first write is always sent, even when it
 * equals the rebase level, so the trainer really leaves SIM. Releasing goes back to SIM at 0 % grade.
 */
export class ErgSender {
  private readonly trainer: TrainerDevice
  private readonly grade: GradeSender
  /** Where the next rise starts: the last power we asked for, or the rebase point. */
  private level: number = ERG_EASY_W
  private lastAcceptedW: number | null = null
  private lastSendAt: number | null = null
  /** The trainer is in ERG: a setTargetPower succeeded since the last rebase/free/release. */
  private ergActive = false
  private lastFailed = false
  private pending = 0
  private chain: Promise<void> = Promise.resolve()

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
    this.level = fromW !== null && Number.isFinite(fromW) ? clampW(fromW) : ERG_EASY_W
    this.ergActive = false
  }

  update(targetW: number, nowMs: number): void {
    if (!Number.isFinite(targetW) || this.trainer.status !== 'connected') return
    const target = clampW(targetW)
    const retryWait = this.lastFailed && this.lastSendAt !== null && nowMs - this.lastSendAt < ERG_SEND_INTERVAL_MS
    if (target < this.level) {
      if (!retryWait) this.send(target, nowMs) // falls go out at once
      return
    }
    if (target === this.level && this.ergActive) return
    // A rise, or the first write after a rebase that equals the level: one at a time, once per interval.
    if (this.pending > 0) return
    if (this.lastSendAt !== null && nowMs - this.lastSendAt < ERG_SEND_INTERVAL_MS) return
    this.send(Math.min(target, this.level + ERG_MAX_RISE_W_PER_S), nowMs)
  }

  /** Write `w` now, ignoring the rise limit and interval (pause to easy spin). */
  hold(w: number, nowMs: number): void {
    if (!Number.isFinite(w) || this.trainer.status !== 'connected') return
    this.send(clampW(w), nowMs)
  }

  /** SIM 0 % for a free-ride step; the next update ramps up from the rebase point. */
  async free(): Promise<void> {
    await this.release()
  }

  /** SIM 0 % at the end of the ride. */
  async release(): Promise<void> {
    this.ergActive = false
    await this.chain // let writes in progress finish first
    await this.grade.release()
  }

  /** Queue one write; never rejects. The level moves right away (so the rate limit holds) and is restored on failure. */
  private send(w: number, nowMs: number): void {
    const previous = this.level
    this.level = w
    this.lastSendAt = nowMs
    this.pending++
    this.chain = this.chain.then(async () => {
      try {
        await this.trainer.setTargetPower(w)
        this.lastAcceptedW = w
        this.ergActive = true
        this.lastFailed = false
      } catch {
        // The error already reaches the store via onControlError; retry after the interval.
        this.lastFailed = true
        if (this.level === w) this.level = previous
      } finally {
        this.pending--
      }
    })
  }
}
