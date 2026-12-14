export const POSITION_TAU_S = 0.1
export const MAX_EXTRAPOLATE_S = 0.6
export const RESET_BACK_M = 5

/** Wrap an angle to (−π, π]. */
export function wrapAngle(a: number): number {
  const twoPi = 2 * Math.PI
  let r = a % twoPi
  if (r > Math.PI) r -= twoPi
  else if (r <= -Math.PI) r += twoPi
  return r
}

/** Framerate-independent smoothing: target + (current − target)·exp(−dt/τ). */
export function damp(current: number, target: number, dtS: number, tauS: number): number {
  if (!Number.isFinite(dtS)) return current
  if (tauS <= 0) return target
  return target + (current - target) * Math.exp(-Math.max(dtS, 0) / tauS)
}

/** Same smoothing, along the shortest arc. */
export function dampAngle(current: number, target: number, dtS: number, tauS: number): number {
  if (!Number.isFinite(dtS)) return current
  if (tauS <= 0) return wrapAngle(target)
  const diff = wrapAngle(target - current)
  return wrapAngle(current + diff * (1 - Math.exp(-Math.max(dtS, 0) / tauS)))
}

/** The latest ride snapshot and when it arrived. */
export interface Pace {
  distanceM: number
  speedMs: number
  atMs: number
}

/** Dead reckoning: distance + speed × elapsed, with elapsed clamped to [0, maxExtrapolateS]. */
export function predictDistance(p: Pace, nowMs: number, maxExtrapolateS: number = MAX_EXTRAPOLATE_S): number {
  const speed = Number.isFinite(p.speedMs) && p.speedMs > 0 ? p.speedMs : 0
  const elapsedS = Math.min(Math.max((nowMs - p.atMs) / 1000, 0), maxExtrapolateS)
  return p.distanceM + speed * elapsedS
}

/** Smooth displayed distance between 4 Hz ride snapshots. Never goes backwards except on a reset. */
export class RiderMotion {
  private length: number
  private current = 0
  private wasReset = false

  constructor(lengthM: number) {
    this.length = lengthM
  }

  get distanceM(): number {
    return this.current
  }

  get justReset(): boolean {
    return this.wasReset
  }

  reset(distanceM: number): void {
    this.current = Math.min(Math.max(distanceM, 0), this.length)
  }

  setLength(lengthM: number): void {
    this.length = lengthM
    this.current = Math.min(this.current, lengthM)
  }

  update(p: Pace | null, nowMs: number, dtS: number): number {
    this.wasReset = false
    if (p === null || !Number.isFinite(dtS)) return this.current
    const target = Math.min(Math.max(predictDistance(p, nowMs), 0), this.length)
    if (target < this.current - RESET_BACK_M) {
      this.current = target
      this.wasReset = true
    } else {
      this.current = Math.max(this.current, damp(this.current, target, dtS, POSITION_TAU_S))
    }
    return this.current
  }
}
