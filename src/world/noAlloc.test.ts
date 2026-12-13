import { afterEach, describe, expect, it, vi } from 'vitest'

// Count every Vector3 that code importing 'three' constructs (three's own internals are not counted).
const counter = vi.hoisted(() => ({ vector3: 0 }))
vi.mock('three', async (importOriginal) => {
  const actual = await importOriginal<typeof import('three')>()
  class CountingVector3 extends actual.Vector3 {
    constructor(x?: number, y?: number, z?: number) {
      super(x, y, z)
      counter.vector3++
    }
  }
  return { ...actual, Vector3: CountingVector3 }
})

import { demoRoutePoints } from '../route/demo'
import { buildRoute } from '../route/profile'
import { IDLE_SNAPSHOT } from '../ride/rideStore'
import { Avatar } from './engines/retro90s/avatar'
import { makeChaseCameraStep, stepChaseCamera } from './chaseCamera'
import { RiderPose } from './riderPose'
import { buildRoadPath, roadAt, roadSourceFromRoute } from './roadPath'
import { retroEngineInfo } from './testing/retroCore'
import { manualLoopEnv } from './testing/parityScenario'
import { createWorldCore } from './worldCore'

afterEach(() => vi.unstubAllGlobals())

describe('no per-frame allocation', () => {
  it('Avatar.update constructs no Vector3 after warm-up', () => {
    const avatar = new Avatar()
    const pose = { x: 1, y: 2, z: 3, headingRad: 0.3, pitchRad: 0.05, leanRad: 0.1, crankRad: 0, wheelRad: 0 }
    for (let i = 0; i < 10; i++) avatar.update(pose)
    const before = counter.vector3
    for (let i = 0; i < 100; i++) {
      pose.x += 0.1
      pose.crankRad += 0.2
      avatar.update(pose)
    }
    expect(counter.vector3 - before).toBe(0)
    avatar.dispose()
  })

  it('RiderPose.update allocates no Vector3', () => {
    const pose = new RiderPose()
    const input = { gradePct: 5, curvaturePerM: 0.01, speedMs: 8, cadenceRpm: 90, dtS: 0.016 }
    for (let i = 0; i < 10; i++) pose.update(input)
    const before = counter.vector3
    for (let i = 0; i < 100; i++) pose.update(input)
    expect(counter.vector3 - before).toBe(0)
  })

  it('roadAt and stepChaseCamera reuse the object they are given', () => {
    const path = buildRoadPath(roadSourceFromRoute(buildRoute('d', demoRoutePoints())))
    const out = roadAt(path, 0)
    expect(roadAt(path, 123.4, out)).toBe(out)
    expect(out).toEqual(roadAt(path, 123.4))
    const step = makeChaseCameraStep()
    const pose = { x: 0, y: 0, z: 0, headingRad: 0.3 }
    const fresh = stepChaseCamera({ yawRad: 0, baseY: 0 }, pose, 0.1)
    expect(stepChaseCamera(step.state, pose, 0.1, step)).toBe(step)
    expect(step).toEqual(fresh)
  })

  it('core and 90s engine frames construct no Vector3 after warm-up', async () => {
    const env = manualLoopEnv()
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
    let t = 0
    const snapshot = { ...IDLE_SNAPSHOT, status: 'riding' as const, speedMs: 10 }
    const info = retroEngineInfo(() => ({
      domElement: document.createElement('canvas'), setPixelRatio() {}, setSize() {}, render() {}, dispose() {},
    }))
    const core = createWorldCore({
      container: document.createElement('div'),
      source: { getSnapshot: () => snapshot, subscribe: () => () => {}, getCadenceRpm: () => 80 },
      loopEnv: env,
      now: () => t,
      engine: info,
      fallback: info,
    })
    core.setRoute(buildRoute('d', demoRoutePoints()))
    await new Promise<void>((resolve) => setTimeout(resolve, 0))
    expect(core.stats.engineId).toBe('retro90s')
    const frame = () => {
      t += 16.667
      env.fire(t)
    }
    for (let i = 0; i < 20; i++) frame()
    const before = counter.vector3
    for (let i = 0; i < 100; i++) frame()
    expect(counter.vector3 - before).toBe(0)
    expect(core.stats.frames).toBe(120)
    core.dispose()
  })
})
