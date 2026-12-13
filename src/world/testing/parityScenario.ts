import type { Camera, Scene } from 'three'
import { IDLE_SNAPSHOT } from '../../ride/rideStore'
import type { RideSnapshot } from '../../ride/rideSession'
import { demoRoutePoints } from '../../route/demo'
import { buildRoute } from '../../route/profile'
import type { Route } from '../../route/types'
import type { LoopEnv } from '../frameLoop'
import type { WorldSource } from '../worldSource'
import { describeScene, type SceneDescription } from './describeScene'

export interface ParityRenderer {
  domElement: HTMLCanvasElement
  setPixelRatio(n: number): void
  setSize(width: number, height: number, updateStyle?: boolean): void
  render(scene: Scene, camera: Camera): void
  dispose(): void
  forceContextLoss?(): void
}

export interface ParityMountOptions {
  container: HTMLElement
  source: WorldSource
  loopEnv: LoopEnv
  now: () => number
  createRenderer: () => ParityRenderer
}

export interface ParityMount {
  setRoute(route: Route | null): void
  dispose(): void
  /** Resolves once the world can draw (engines that load asynchronously). */
  ready?: Promise<void>
}

export interface ParityShot {
  frame: number
  scene: SceneDescription
}

export const PARITY_FRAMES = [1, 60, 120]
const DT_S = 1 / 60
const SPEED_MS = 8

export function manualLoopEnv(): LoopEnv & { fire(t: number): void } {
  let cb: ((t: number) => void) | null = null
  return {
    requestFrame: (c) => {
      cb = c
      return 1
    },
    cancelFrame: () => {
      cb = null
    },
    isHidden: () => false,
    onVisibilityChange: () => () => {},
    fire(t) {
      const c = cb
      cb = null
      c?.(t)
    },
  }
}

/** Rides the demo route at 8 m/s for 120 frames and records what is drawn at frames 1, 60 and 120. */
export async function runParityScenario(mount: (opts: ParityMountOptions) => ParityMount): Promise<ParityShot[]> {
  const route = buildRoute('d', demoRoutePoints())
  const env = manualLoopEnv()
  const container = document.createElement('div')
  document.body.appendChild(container)
  let snapshot: RideSnapshot = { ...IDLE_SNAPSHOT, status: 'riding', speedMs: SPEED_MS }
  const listeners = new Set<() => void>()
  const source: WorldSource = {
    getSnapshot: () => snapshot,
    subscribe: (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    getCadenceRpm: () => 90,
  }
  let timeMs = 0
  const last = { scene: null as Scene | null, camera: null as Camera | null }
  const renderer: ParityRenderer = {
    domElement: document.createElement('canvas'),
    setPixelRatio: () => {},
    setSize: () => {},
    render: (scene, camera) => {
      last.scene = scene
      last.camera = camera
    },
    dispose: () => {},
    forceContextLoss: () => {},
  }
  const world = mount({ container, source, loopEnv: env, now: () => timeMs, createRenderer: () => renderer })
  await world.ready
  world.setRoute(route)
  const shots: ParityShot[] = []
  for (let frame = 1; frame <= PARITY_FRAMES[PARITY_FRAMES.length - 1]; frame++) {
    timeMs += DT_S * 1000
    snapshot = { ...snapshot, distanceM: SPEED_MS * frame * DT_S, elapsedS: frame * DT_S }
    for (const l of listeners) l()
    env.fire(timeMs)
    if (PARITY_FRAMES.includes(frame)) {
      if (!last.scene || !last.camera) throw new Error('nothing was rendered')
      shots.push({ frame, scene: describeScene(last.scene, last.camera) })
    }
  }
  world.dispose()
  container.remove()
  return shots
}
