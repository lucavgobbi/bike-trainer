import type { RideStatus } from '../ride/rideSession'

export const CAMERA_FOV_DEG = 60

export interface RiderFrame {
  /** False while there is no route: draw no rider. */
  visible: boolean
  x: number
  y: number
  z: number
  headingRad: number
  pitchRad: number
  leanRad: number
  crankRad: number
  wheelRad: number
  speedMs: number
  gradePct: number
  curvaturePerM: number
}

export interface CameraFrame {
  x: number
  y: number
  z: number
  lookX: number
  lookY: number
  lookZ: number
  fovDeg: number
}

/** Boats and other riders (milestone 6). Always empty for now. */
export interface ActorState {
  kind: string
  x: number
  y: number
  z: number
  headingRad: number
}

/**
 * Everything an engine needs to draw one frame. The core owns one object and rewrites it every frame:
 * engines read it during render() and never keep it.
 */
export interface FrameState {
  timeS: number
  dtS: number
  status: RideStatus
  rider: RiderFrame
  camera: CameraFrame
  actors: readonly ActorState[]
}

export function createFrameState(): FrameState {
  return {
    timeS: 0,
    dtS: 0,
    status: 'idle',
    rider: {
      visible: false, x: 0, y: 0, z: 0, headingRad: 0, pitchRad: 0, leanRad: 0, crankRad: 0, wheelRad: 0,
      speedMs: 0, gradePct: 0, curvaturePerM: 0,
    },
    camera: { x: 0, y: 2.2, z: 6, lookX: 0, lookY: 1, lookZ: 0, fovDeg: CAMERA_FOV_DEG },
    actors: [],
  }
}
