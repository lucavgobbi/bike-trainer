export const MAX_FRAME_DT_S = 0.1

export interface LoopEnv {
  requestFrame(cb: (timeMs: number) => void): number
  cancelFrame(id: number): void
  isHidden(): boolean
  /** Returns the unsubscribe. */
  onVisibilityChange(cb: () => void): () => void
}

export const browserLoopEnv: LoopEnv = {
  requestFrame: (cb) => requestAnimationFrame(cb),
  cancelFrame: (id) => cancelAnimationFrame(id),
  isHidden: () => document.visibilityState === 'hidden',
  onVisibilityChange: (cb) => {
    document.addEventListener('visibilitychange', cb)
    return () => document.removeEventListener('visibilitychange', cb)
  },
}

/** requestAnimationFrame loop with a bounded dt that pauses while the tab is hidden. */
export class FrameLoop {
  private readonly onFrame: (dtS: number, nowMs: number) => void
  private readonly env: LoopEnv
  private readonly unsubscribe: () => void
  private wanted = false
  private frameId: number | null = null
  private lastMs: number | null = null
  private generation = 0

  constructor(onFrame: (dtS: number, nowMs: number) => void, env: LoopEnv = browserLoopEnv) {
    this.onFrame = onFrame
    this.env = env
    this.unsubscribe = env.onVisibilityChange(() => this.onVisibility())
  }

  get running(): boolean {
    return this.frameId !== null
  }

  start(): void {
    this.wanted = true
    this.schedule()
  }

  stop(): void {
    this.wanted = false
    this.cancel()
  }

  dispose(): void {
    this.stop()
    this.unsubscribe()
  }

  private schedule(): void {
    if (!this.wanted || this.frameId !== null || this.env.isHidden()) return
    // the first frame after (re)starting has dt 0, so a pause never shows up as a spike
    this.lastMs = null
    this.request()
  }

  /** Every request gets a new generation; a callback from an older one (cancelled, superseded) is ignored. */
  private request(): void {
    const gen = ++this.generation
    this.frameId = this.env.requestFrame((t) => this.frame(t, gen))
  }

  private cancel(): void {
    if (this.frameId !== null) this.env.cancelFrame(this.frameId)
    this.frameId = null
    this.lastMs = null
    this.generation++
  }

  private onVisibility(): void {
    if (this.env.isHidden()) this.cancel()
    else this.schedule()
  }

  private frame(timeMs: number, gen: number): void {
    if (gen !== this.generation) return
    this.frameId = null
    const dtS = this.lastMs === null ? 0 : Math.min(Math.max((timeMs - this.lastMs) / 1000, 0), MAX_FRAME_DT_S)
    this.lastMs = timeMs
    this.onFrame(dtS, timeMs)
    // onFrame may have called start()/stop(); only continue the chain if nothing else did
    if (this.wanted && this.frameId === null && !this.env.isHidden()) this.request()
  }
}
