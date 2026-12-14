import type { RideLibrary } from '../storage/rideLibrary'
import type { Recorder } from './recorder'
import type { RideSample } from './types'

export const AUTOSAVE_INTERVAL_MS = 10_000

export interface AutosaverOptions {
  intervalMs?: number
  /** Called with the new `error` whenever it changes (a message, or null once saving works again). */
  onError?(error: string | null): void
}

/** Writes a recorder's meta and new samples to storage on a timer and on demand. A failed write is retried with the next one. */
export class Autosaver {
  private readonly lib: RideLibrary
  private readonly recorder: Recorder
  private readonly intervalMs: number
  private readonly onError: ((error: string | null) => void) | undefined
  private timer: ReturnType<typeof setInterval> | null = null
  private queue: Promise<void> = Promise.resolve()
  /** Samples drained from the recorder but not yet stored. */
  private carry: RideSample[] = []
  private stored = 0
  error: string | null = null

  constructor(lib: RideLibrary, recorder: Recorder, opts: AutosaverOptions = {}) {
    this.lib = lib
    this.recorder = recorder
    this.intervalMs = opts.intervalMs ?? AUTOSAVE_INTERVAL_MS
    this.onError = opts.onError
  }

  start(): void {
    if (this.timer) return
    this.timer = setInterval(() => void this.flush(), this.intervalMs)
    // Store the meta now, so a reload before the first interval still leaves something to recover.
    this.queue = this.queue.then(() => this.writeMeta())
  }

  private async writeMeta(): Promise<void> {
    try {
      await this.lib.saveMeta(this.recorder.meta)
    } catch (e) {
      this.setError(e instanceof Error ? e.message : 'Could not save the ride')
    }
  }

  /** Saves what is new; never rejects. Calls are serialised so chunks are appended in order. */
  flush(): Promise<void> {
    this.queue = this.queue.then(() => this.write())
    return this.queue
  }

  async stop(): Promise<void> {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
    await this.flush()
  }

  private setError(error: string | null): void {
    if (error === this.error) return
    this.error = error
    this.onError?.(error)
  }

  private async write(): Promise<void> {
    const pending = [...this.carry, ...this.recorder.drain()]
    this.carry = pending
    try {
      await this.lib.appendSamples(this.recorder.meta.id, this.stored, pending)
      this.stored += pending.length
      this.carry = []
      await this.lib.saveMeta(this.recorder.meta)
      this.setError(null)
    } catch (e) {
      this.setError(e instanceof Error ? e.message : 'Could not save the ride')
    }
  }
}
