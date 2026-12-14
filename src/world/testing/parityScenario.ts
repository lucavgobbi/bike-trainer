import type { Camera, Scene } from 'three'
import { IDLE_SNAPSHOT } from '../../ride/rideStore'
import type { RideSnapshot } from '../../ride/rideSession'
import { demoRoutePoints } from '../../route/demo'
import { buildRoute } from '../../route/profile'
import type { GpxPoint, Route } from '../../route/types'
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

const SPEED_MS = 8

/** The demo points with a sideways wiggle between 400 m and 1900 m, so the road bends. */
export function curvyDemoPoints(): GpxPoint[] {
  const pts = demoRoutePoints()
  return pts.map((p, i) => {
    const d = i * 25
    const t = (d - 400) / 1500
    const wiggle = t > 0 && t < 1 ? Math.sin(t * Math.PI * 6) * 0.0012 * Math.sin(t * Math.PI) : 0
    return { lat: p.lat, lon: p.lon + wiggle, eleM: p.eleM }
  })
}

/** A second route for the route-change phase: the demo points the other way round. */
export function reversedDemoPoints(): GpxPoint[] {
  return demoRoutePoints().toReversed()
}

export interface ManualLoopEnv extends LoopEnv {
  fire(t: number): void
  setHidden(hidden: boolean): void
  readonly requests: number
}

export function manualLoopEnv(): ManualLoopEnv {
  let cb: ((t: number) => void) | null = null
  let visibility: (() => void) | null = null
  let hidden = false
  let requests = 0
  return {
    requestFrame: (c) => {
      requests++
      cb = c
      return 1
    },
    cancelFrame: () => {
      cb = null
    },
    isHidden: () => hidden,
    onVisibilityChange: (c) => {
      visibility = c
      return () => {
        visibility = null
      }
    },
    fire(t) {
      const c = cb
      cb = null
      c?.(t)
    },
    setHidden(h) {
      hidden = h
      visibility?.()
    },
    get requests() {
      return requests
    },
  }
}

/**
 * Rides a curvy route and records what is drawn at chosen frames:
 *  1. 120 frames at 60 fps, 8 m/s (shots at 1, 60, 120)
 *  2. 700 frames at 10 fps, 20 m/s: 1.4 km through the bends, chunks stream in and out (shot every 100th)
 *  3. 20 frames paused, then 30 frames riding again
 *  4. a route change to a reversed route, 10 frames
 */
export async function runParityScenario(mount: (opts: ParityMountOptions) => ParityMount): Promise<ParityShot[]> {
  const route = buildRoute('d', curvyDemoPoints())
  const route2 = buildRoute('r', reversedDemoPoints())
  const env = manualLoopEnv()
  const container = document.createElement('div')
  document.body.appendChild(container)
  let snapshot: RideSnapshot = Object.assign({}, IDLE_SNAPSHOT, { status: 'riding' as const, speedMs: SPEED_MS })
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
  let frame = 0
  let distanceM = 0
  const run = (frames: number, dtS: number, speedMs: number, status: 'riding' | 'paused', shotEvery: number, shotAt: number[] = []) => {
    for (let i = 1; i <= frames; i++) {
      frame++
      timeMs += dtS * 1000
      distanceM += status === 'riding' ? speedMs * dtS : 0
      snapshot = Object.assign({}, snapshot, { status, speedMs: status === 'riding' ? speedMs : 0, distanceM, elapsedS: timeMs / 1000 })
      for (const l of listeners) l()
      env.fire(timeMs)
      if (i % shotEvery === 0 || shotAt.includes(i)) {
        if (!last.scene || !last.camera) throw new Error('nothing was rendered')
        shots.push({ frame, scene: describeScene(last.scene, last.camera) })
      }
    }
  }
  run(120, 1 / 60, SPEED_MS, 'riding', 60, [1])
  run(700, 0.1, 20, 'riding', 100)
  run(20, 0.1, 0, 'paused', 20, [1])
  run(30, 0.1, 20, 'riding', 30, [1])
  world.setRoute(route2)
  distanceM = 0
  run(10, 0.1, 10, 'riding', 10, [1])
  world.dispose()
  container.remove()
  return shots
}
