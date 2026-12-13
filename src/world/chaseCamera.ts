import { damp, dampAngle, wrapAngle } from './motion'

export const CAMERA_BACK_M = 6
export const CAMERA_HEIGHT_M = 2.2
export const CAMERA_LOOK_AHEAD_M = 4
export const CAMERA_LOOK_HEIGHT_M = 1
export const YAW_TAU_S = 0.4
export const HEIGHT_TAU_S = 0.3
export const MAX_YAW_LAG_RAD = 0.6

export interface RiderPose {
  x: number
  y: number
  z: number
  headingRad: number
}

export interface ChaseCameraState {
  yawRad: number
  baseY: number
}

export interface ChaseCameraView {
  position: { x: number; y: number; z: number }
  lookAt: { x: number; y: number; z: number }
}

/** Starts exactly behind the rider (no swoop). */
export function initChaseCamera(r: RiderPose): ChaseCameraState {
  return { yawRad: r.headingRad, baseY: r.y }
}

export interface ChaseCameraStep {
  state: ChaseCameraState
  view: ChaseCameraView
}

/** A reusable result for stepChaseCamera's `out`. */
export function makeChaseCameraStep(): ChaseCameraStep {
  return { state: { yawRad: 0, baseY: 0 }, view: { position: { x: 0, y: 0, z: 0 }, lookAt: { x: 0, y: 0, z: 0 } } }
}

/** With `out`, the result is written into it and nothing is allocated; `s` may be `out.state`. */
export function stepChaseCamera(
  s: ChaseCameraState,
  r: RiderPose,
  dtS: number,
  out: ChaseCameraStep = makeChaseCameraStep(),
): ChaseCameraStep {
  // The yaw trails the road heading, but never by more than MAX_YAW_LAG_RAD.
  const damped = dampAngle(s.yawRad, r.headingRad, dtS, YAW_TAU_S)
  const lag = Math.max(-MAX_YAW_LAG_RAD, Math.min(MAX_YAW_LAG_RAD, wrapAngle(damped - r.headingRad)))
  const yawRad = wrapAngle(r.headingRad + lag)
  const baseY = damp(s.baseY, r.y, dtS, HEIGHT_TAU_S)
  // f = horizontal forward direction of the smoothed yaw
  const fx = Math.sin(yawRad)
  const fz = -Math.cos(yawRad)
  out.state.yawRad = yawRad
  out.state.baseY = baseY
  const { position, lookAt } = out.view
  position.x = r.x - fx * CAMERA_BACK_M
  position.y = baseY + CAMERA_HEIGHT_M
  position.z = r.z - fz * CAMERA_BACK_M
  lookAt.x = r.x + fx * CAMERA_LOOK_AHEAD_M
  lookAt.y = baseY + CAMERA_LOOK_HEIGHT_M
  lookAt.z = r.z + fz * CAMERA_LOOK_AHEAD_M
  return out
}
