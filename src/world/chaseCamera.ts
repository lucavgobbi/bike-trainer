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

export function stepChaseCamera(
  s: ChaseCameraState,
  r: RiderPose,
  dtS: number,
): { state: ChaseCameraState; view: ChaseCameraView } {
  // The yaw trails the road heading, but never by more than MAX_YAW_LAG_RAD.
  const damped = dampAngle(s.yawRad, r.headingRad, dtS, YAW_TAU_S)
  const lag = Math.max(-MAX_YAW_LAG_RAD, Math.min(MAX_YAW_LAG_RAD, wrapAngle(damped - r.headingRad)))
  const yawRad = wrapAngle(r.headingRad + lag)
  const baseY = damp(s.baseY, r.y, dtS, HEIGHT_TAU_S)
  // f = horizontal forward direction of the smoothed yaw
  const fx = Math.sin(yawRad)
  const fz = -Math.cos(yawRad)
  return {
    state: { yawRad, baseY },
    view: {
      position: { x: r.x - fx * CAMERA_BACK_M, y: baseY + CAMERA_HEIGHT_M, z: r.z - fz * CAMERA_BACK_M },
      lookAt: { x: r.x + fx * CAMERA_LOOK_AHEAD_M, y: baseY + CAMERA_LOOK_HEIGHT_M, z: r.z + fz * CAMERA_LOOK_AHEAD_M },
    },
  }
}
