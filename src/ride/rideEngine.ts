import { routeAt } from '../route/profile'
import type { Route } from '../route/types'
import { MAX_SUBSTEP_S, stepSpeed, type PhysicsParams } from './physics'

/** A longer gap (hidden tab, throttled timer) is cut to this, so the rider never teleports. */
export const MAX_STEP_S = 2

export interface RideState {
  distanceM: number
  elapsedS: number
  speedMs: number
  gradePct: number
  eleM: number
  lat: number
  lon: number
  finished: boolean
}

/** Integrates position and speed along a route from the power the rider produces. */
export class RideEngine {
  private readonly route: Route
  private distanceM = 0
  private elapsedS = 0
  private speedMs = 0
  private finished = false
  private paused = false
  private readonly holdAtEnd: boolean

  /** holdAtEnd: reaching the end of the road stops the rider there instead of finishing the ride. */
  constructor(route: Route, opts?: { holdAtEnd?: boolean }) {
    this.route = route
    this.holdAtEnd = opts?.holdAtEnd ?? false
  }

  step(dtS: number, powerW: number | null, params: PhysicsParams): void {
    if (this.paused || this.finished) return
    const dt = Number.isFinite(dtS) ? Math.min(MAX_STEP_S, Math.max(0, dtS)) : 0
    if (dt === 0) return
    const power = powerW === null || !Number.isFinite(powerW) ? 0 : powerW
    const n = Math.ceil(dt / MAX_SUBSTEP_S)
    const sub = dt / n
    for (let i = 0; i < n && !this.finished; i++) {
      const grade = routeAt(this.route, this.distanceM).gradePct
      const v0 = this.speedMs
      const v1 = stepSpeed(v0, power, grade, sub, params)
      this.speedMs = v1
      this.distanceM += ((v0 + v1) / 2) * sub
      this.elapsedS += sub
      if (this.distanceM >= this.route.lengthM) {
        this.distanceM = this.route.lengthM
        if (this.holdAtEnd) this.speedMs = 0
        else this.finished = true
      }
    }
  }

  get state(): RideState {
    const at = routeAt(this.route, this.distanceM)
    return {
      distanceM: this.distanceM,
      elapsedS: this.elapsedS,
      speedMs: this.speedMs,
      gradePct: at.gradePct,
      eleM: at.eleM,
      lat: at.lat,
      lon: at.lon,
      finished: this.finished,
    }
  }

  pause(): void {
    this.paused = true
    this.speedMs = 0
  }

  resume(): void {
    this.paused = false
  }
}
