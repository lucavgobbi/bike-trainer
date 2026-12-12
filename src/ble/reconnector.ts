import { Emitter } from '../util/emitter'

export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'reconnecting'

/** 1 s, 2 s, 4 s, … capped at 30 s. */
export function backoffMs(attempt: number): number {
  return Math.min(1000 * 2 ** attempt, 30000)
}

/**
 * Connects once on `start()` (failure is surfaced to the caller), then after an unexpected drop
 * (`handleDisconnect`) retries with exponential backoff until it succeeds or `stop()` is called.
 */
export class Reconnector {
  status: ConnectionStatus = 'disconnected'
  private readonly connectOnce: () => Promise<void>
  private readonly statusEmitter = new Emitter<ConnectionStatus>()
  private timer: ReturnType<typeof setTimeout> | null = null
  private run = 0

  constructor(connectOnce: () => Promise<void>) {
    this.connectOnce = connectOnce
  }

  onStatus(cb: (s: ConnectionStatus) => void): () => void {
    return this.statusEmitter.on(cb)
  }

  async start(): Promise<void> {
    const run = ++this.run
    this.setStatus('connecting')
    try {
      await this.connectOnce()
    } catch (e) {
      if (run === this.run) this.setStatus('disconnected')
      throw e
    }
    if (run === this.run) this.setStatus('connected')
  }

  handleDisconnect(): void {
    if (this.status !== 'connected') return
    const run = ++this.run
    this.setStatus('reconnecting')
    this.scheduleAttempt(run, 0)
  }

  stop(): void {
    this.run++
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    this.setStatus('disconnected')
  }

  private scheduleAttempt(run: number, attempt: number): void {
    this.timer = setTimeout(async () => {
      this.timer = null
      if (run !== this.run) return
      try {
        await this.connectOnce()
      } catch {
        if (run === this.run) this.scheduleAttempt(run, attempt + 1)
        return
      }
      if (run === this.run) this.setStatus('connected')
    }, backoffMs(attempt))
  }

  private setStatus(s: ConnectionStatus): void {
    if (this.status === s) return
    this.status = s
    this.statusEmitter.emit(s)
  }
}
