export interface FrameStats {
  fps: number
  worstMs: number
  engineId: string | null
}

/** Capacity for the window at up to this many frames per second (a 240 Hz display is the most we plan for). */
const MAX_FPS = 240

/**
 * Frame times over the last `windowS` seconds. A fixed ring buffer: add() never allocates, and read() reuses one object,
 * so it can run every frame.
 */
export class FrameStatsMeter {
  private readonly windowS: number
  private readonly dts: Float64Array
  private head = 0 // next slot to write
  private size = 0
  private readonly out: FrameStats = { fps: 0, worstMs: 0, engineId: null }

  constructor(windowS = 3) {
    this.windowS = windowS
    this.dts = new Float64Array(Math.ceil(windowS * MAX_FPS) + 1)
  }

  /** Ignores anything that is not a positive, finite frame time (the first frame after a restart has dt 0). */
  add(dtS: number): void {
    if (!(dtS > 0) || !Number.isFinite(dtS)) return
    this.dts[this.head] = dtS
    this.head = (this.head + 1) % this.dts.length
    if (this.size < this.dts.length) this.size++
  }

  reset(): void {
    this.head = 0
    this.size = 0
  }

  /** The returned object is reused by the next read(): copy what you keep. */
  read(engineId: string | null = null): FrameStats {
    let total = 0
    let frames = 0
    let worst = 0
    for (let i = 0; i < this.size && total < this.windowS; i++) {
      const dt = this.dts[(this.head - 1 - i + this.dts.length) % this.dts.length]
      total += dt
      frames++
      if (dt > worst) worst = dt
    }
    this.out.fps = total > 0 ? frames / total : 0
    this.out.worstMs = worst * 1000
    this.out.engineId = engineId
    return this.out
  }
}
