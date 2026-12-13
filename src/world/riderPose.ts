import { advanceCrank, advanceWheel, leanRad, pitchRad } from './avatarMath'
import { damp } from './motion'

export const PITCH_TAU_S = 0.2
export const LEAN_TAU_S = 0.25

export interface RiderPoseInput {
  gradePct: number
  curvaturePerM: number
  speedMs: number
  /** null = coasting */
  cadenceRpm: number | null
  dtS: number
}

const finite = (v: number) => (Number.isFinite(v) ? v : 0)

/** The rider's smoothed pose: the same numbers go to every render engine. */
export class RiderPose {
  crankRad = 0
  wheelRad = 0
  pitchRad = 0
  leanRad = 0

  reset(): void {
    this.crankRad = 0
    this.wheelRad = 0
    this.pitchRad = 0
    this.leanRad = 0
  }

  update(input: RiderPoseInput): void {
    const dt = Number.isFinite(input.dtS) ? Math.max(input.dtS, 0) : 0
    this.crankRad = advanceCrank(this.crankRad, input.cadenceRpm, dt)
    this.wheelRad = advanceWheel(this.wheelRad, input.speedMs, dt)
    this.pitchRad = damp(this.pitchRad, pitchRad(finite(input.gradePct)), dt, PITCH_TAU_S)
    this.leanRad = damp(this.leanRad, leanRad(finite(input.speedMs), finite(input.curvaturePerM)), dt, LEAN_TAU_S)
  }
}
