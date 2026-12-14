import { afterEach, describe, expect, it, vi } from 'vitest'
import { IDLE_SNAPSHOT } from '../ride/rideStore'
import type { RideSnapshot } from '../ride/rideSession'
import { demoRoutePoints } from '../route/demo'
import { buildRoute } from '../route/profile'
import { initChaseCamera, makeChaseCameraStep, stepChaseCamera } from './chaseCamera'
import { buildRoadPath, roadAt, roadSourceFromRoute } from './roadPath'
import { routeSeed } from './rng'
import { fakeEngineInfo, type FakeEngineInfo } from './testing/fakeEngine'
import { manualLoopEnv } from './testing/parityScenario'
import { createWorldCore, type WorldCoreHandle, type WorldStatus } from './worldCore'
import type { WorldSource } from './worldSource'

const demo = buildRoute('d', demoRoutePoints())
const other = buildRoute('o', demoRoutePoints().toReversed())
const FRAME_MS = 1000 / 60

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0))
const withoutResize = (log: string[]) => log.filter((l) => l !== 'resize')

interface Harness {
  core: WorldCoreHandle
  container: HTMLElement
  statuses: WorldStatus[]
  engines: [string | null, boolean][]
  push(s: Partial<RideSnapshot>): void
  frames(n: number): void
  readonly t: number
}

function setup(engine: FakeEngineInfo, fallback: FakeEngineInfo = fakeEngineInfo('fallback'), initial: Partial<RideSnapshot> = {}, themeId?: string, themeFor?: (id: string) => string | undefined): Harness {
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
  const env = manualLoopEnv()
  const container = document.createElement('div')
  document.body.appendChild(container)
  let snapshot: RideSnapshot = { ...IDLE_SNAPSHOT, status: 'riding', speedMs: 10, ...initial }
  let listener: (() => void) | null = null as (() => void) | null
  const source: WorldSource = {
    getSnapshot: () => snapshot,
    subscribe: (cb) => {
      listener = cb
      return () => {
        listener = null
      }
    },
    getCadenceRpm: () => 90,
  }
  let t = 0
  const statuses: WorldStatus[] = []
  const engines: [string | null, boolean][] = []
  const core = createWorldCore({
    container, source, engine, themeId, themeFor, fallback, loopEnv: env, now: () => t,
    onStatus: (s) => statuses.push(s),
    onEngine: (id, fellBack) => engines.push([id, fellBack]),
  })
  return {
    core, container, statuses, engines,
    push(s) {
      snapshot = { ...snapshot, ...s }
      listener?.()
    },
    frames(n) {
      for (let i = 0; i < n; i++) {
        t += FRAME_MS
        env.fire(t)
      }
    },
    get t() {
      return t
    },
  }
}

afterEach(() => vi.unstubAllGlobals())

describe('mounting', () => {
  it('mounts the engine and fills the first window', async () => {
    const a = fakeEngineInfo('a')
    const h = setup(a)
    h.core.setRoute(demo)
    await flush()
    h.frames(2)
    expect(withoutResize(a.log).slice(0, 6)).toEqual(['create', `setWorld:${routeSeed(demo)}`, 'add:0', 'add:1', 'add:2', 'add:3'])
    expect(a.log.filter((l) => l === 'render')).toHaveLength(2)
    expect(h.statuses).toEqual(['loading', 'running'])
    expect(h.engines).toEqual([[null, false], ['a', false]])
    expect(h.container.querySelectorAll('canvas')).toHaveLength(1)
  })

  it('builds the first window at setRoute when the engine is already running', async () => {
    const a = fakeEngineInfo('a')
    const h = setup(a)
    await flush()
    h.core.setRoute(demo)
    expect(withoutResize(a.log).slice(-5)).toEqual([`setWorld:${routeSeed(demo)}`, 'add:0', 'add:1', 'add:2', 'add:3'])
  })

  it('hands the engine the same frame object every frame and never an actor', async () => {
    const a = fakeEngineInfo('a')
    const h = setup(a)
    h.core.setRoute(demo)
    await flush()
    h.frames(1)
    const first = a.engines[0].lastFrameRef
    h.frames(5)
    expect(a.engines[0].lastFrameRef).toBe(first)
    expect(first!.actors).toEqual([])
    expect(first!.camera.fovDeg).toBe(60)
  })

  it('adds at most one chunk per frame while riding', async () => {
    const a = fakeEngineInfo('a')
    const h = setup(a)
    h.core.setRoute(demo)
    await flush()
    h.frames(2)
    a.log.length = 0
    h.push({ distanceM: 2500 }) // a jump
    h.frames(10)
    let addsSinceRender = 0
    let maxAdds = 0
    let total = 0
    for (const entry of a.log) {
      if (entry.startsWith('add:')) {
        addsSinceRender++
        total++
      }
      if (entry === 'render') {
        maxAdds = Math.max(maxAdds, addsSinceRender)
        addsSinceRender = 0
      }
    }
    expect(total).toBeGreaterThan(3)
    expect(maxAdds).toBe(1)
  })

  it('replays every live chunk on swap', async () => {
    const a = fakeEngineInfo('a')
    const b = fakeEngineInfo('b')
    const h = setup(a)
    h.core.setRoute(demo)
    await flush()
    h.push({ distanceM: 900 })
    h.frames(30)
    const live = h.core.stats.liveChunks
    expect(live).toBeGreaterThan(3)
    h.core.setEngine(b)
    await flush()
    const adds = b.log.filter((l) => l.startsWith('add:'))
    expect(adds).toHaveLength(live)
    expect(withoutResize(b.log).slice(0, 2)).toEqual(['create', `setWorld:${routeSeed(demo)}`])
    expect(h.engines[h.engines.length - 1]).toEqual(['b', false])
    expect(a.liveEngines()).toHaveLength(0)
  })
})

describe('swapping engines', () => {
  /** Rides 300 frames, optionally swaps, then rides one more; returns the last frame of the new run. */
  async function ride(swap: boolean) {
    const a = fakeEngineInfo('a')
    const b = fakeEngineInfo('b')
    const h = setup(a)
    h.core.setRoute(demo)
    await flush()
    for (let i = 0; i < 300; i++) {
      h.push({ distanceM: (10 * (i + 1)) / 60 })
      h.frames(1)
    }
    if (swap) {
      h.core.setEngine(b)
      await flush()
    }
    h.push({ distanceM: (10 * 301) / 60 })
    h.frames(1)
    return { frame: (swap ? b : a).engines[0].lastFrame!, firstOfNew: swap ? b.engines[0].firstFrame! : null, b }
  }

  it('swap keeps motion and camera', async () => {
    const plain = await ride(false)
    const swapped = await ride(true)
    expect(swapped.frame.rider.z).toBeLessThan(-40) // rode on, did not restart
    expect(swapped.firstOfNew).toBe(swapped.frame)
    for (const k of ['x', 'y', 'z', 'headingRad', 'pitchRad', 'leanRad', 'crankRad', 'wheelRad', 'speedMs'] as const) {
      expect(swapped.frame.rider[k]).toBeCloseTo(plain.frame.rider[k], 6)
    }
    for (const k of ['x', 'y', 'z', 'lookX', 'lookY', 'lookZ'] as const) {
      expect(swapped.frame.camera[k]).toBeCloseTo(plain.frame.camera[k], 6)
    }
    expect(swapped.frame.timeS).toBeCloseTo(plain.frame.timeS, 9)
  })

  it('keeps riding while the new engine loads', async () => {
    const a = fakeEngineInfo('a')
    const b = fakeEngineInfo('b', { loadDelay: true })
    const h = setup(a)
    h.core.setRoute(demo)
    await flush()
    h.core.setEngine(b)
    h.push({ distanceM: 100 })
    h.frames(30)
    expect(a.liveEngines()).toHaveLength(0)
    expect(h.statuses[h.statuses.length - 1]).toBe('loading')
    b.resolveLoad()
    await flush()
    h.frames(1)
    expect(b.engines[0].lastFrame!.rider.z).toBeLessThan(-90)
    expect(h.statuses[h.statuses.length - 1]).toBe('running')
  })

  it('same engine again is a no-op', async () => {
    const a = fakeEngineInfo('a')
    const h = setup(a)
    await flush()
    h.core.setEngine(a)
    await flush()
    expect(a.loads).toBe(1)
  })

  it('stale loads are disposed', async () => {
    const start = fakeEngineInfo('start')
    const a = fakeEngineInfo('a', { loadDelay: true })
    const b = fakeEngineInfo('b', { loadDelay: true })
    const h = setup(start)
    h.core.setRoute(demo)
    await flush()
    h.core.setEngine(a)
    h.core.setEngine(b)
    a.resolveLoad()
    await flush()
    expect(a.engines).toHaveLength(0) // never created
    b.resolveLoad()
    await flush()
    expect(a.engines).toHaveLength(0)
    expect(b.engines).toHaveLength(1)
    expect(start.liveEngines()).toHaveLength(0)
    expect(h.container.querySelectorAll('canvas')).toHaveLength(1)
    expect(h.engines).toEqual([[null, false], ['start', false], [null, false], [null, false], ['b', false]])
    h.frames(2)
    expect(b.log.filter((l) => l === 'render')).toHaveLength(2)
  })

  it('stale loads are disposed when the older one resolves last', async () => {
    const a = fakeEngineInfo('a', { loadDelay: true })
    const b = fakeEngineInfo('b', { loadDelay: true })
    const h = setup(fakeEngineInfo('start'))
    await flush()
    h.core.setEngine(a)
    h.core.setEngine(b)
    b.resolveLoad()
    await flush()
    a.resolveLoad()
    await flush()
    expect(a.engines).toHaveLength(0)
    expect(b.liveEngines()).toHaveLength(1)
    expect(h.container.querySelectorAll('canvas')).toHaveLength(1)
  })

  it('late engine gets the current route', async () => {
    const a = fakeEngineInfo('a', { loadDelay: true })
    const h = setup(a)
    h.core.setRoute(demo)
    h.core.setRoute(other)
    a.resolveLoad()
    await flush()
    const worlds = a.log.filter((l) => l.startsWith('setWorld'))
    expect(worlds).toEqual([`setWorld:${routeSeed(other)}`])
    expect(a.log.filter((l) => l.startsWith('add:')).length).toBeGreaterThan(0)
  })

  it('late engine gets an empty world when the route was cleared', async () => {
    const a = fakeEngineInfo('a', { loadDelay: true })
    const h = setup(a)
    h.core.setRoute(demo)
    h.core.setRoute(null)
    a.resolveLoad()
    await flush()
    expect(a.log.filter((l) => l.startsWith('setWorld'))).toEqual(['setWorld:null'])
    expect(a.log.filter((l) => l.startsWith('add:'))).toEqual([])
  })

  it('route changes reach a running engine in order: clear, set, fill', async () => {
    const a = fakeEngineInfo('a')
    const h = setup(a)
    await flush()
    h.core.setRoute(demo)
    h.frames(2)
    a.log.length = 0
    h.core.setRoute(demo) // same object: nothing happens
    expect(a.log).toEqual([])
    h.core.setRoute(other)
    expect(a.log).toEqual(['setWorld:null', `setWorld:${routeSeed(other)}`, 'add:0', 'add:1', 'add:2', 'add:3'])
    h.core.setRoute(null)
    expect(a.log[a.log.length - 1]).toBe('setWorld:null')
    h.frames(1)
    expect(a.engines[0].lastFrame!.rider.visible).toBe(false)
  })
})

describe('failures', () => {
  it('falls back on create failure', async () => {
    const a = fakeEngineInfo('a', { failCreate: true })
    const fb = fakeEngineInfo('fallback')
    const h = setup(a, fb)
    h.core.setRoute(demo)
    await flush()
    h.frames(2)
    expect(h.engines).toEqual([[null, false], [null, false], ['fallback', true]])
    expect(fb.liveEngines()).toHaveLength(1)
    expect(h.statuses[h.statuses.length - 1]).toBe('running')
    expect(fb.log.filter((l) => l.startsWith('add:'))).toHaveLength(4)
  })

  it('clears the fell-back report while the next engine loads', async () => {
    const a = fakeEngineInfo('a', { failCreate: true })
    const fb = fakeEngineInfo('fallback')
    const h = setup(a, fb)
    await flush()
    expect(h.engines[h.engines.length - 1]).toEqual(['fallback', true])
    const b = fakeEngineInfo('b', { loadDelay: true })
    h.core.setEngine(b)
    expect(h.engines[h.engines.length - 1]).toEqual([null, false])
    b.resolveLoad()
    await flush()
    expect(h.engines[h.engines.length - 1]).toEqual(['b', false])
  })

  it('falls back on load failure', async () => {
    const h = setup(fakeEngineInfo('a', { failLoad: true }), fakeEngineInfo('fallback'))
    await flush()
    expect(h.engines).toEqual([[null, false], [null, false], ['fallback', true]])
  })

  it('falls back on render error', async () => {
    const a = fakeEngineInfo('a', { failRenderAfter: 3 })
    const fb = fakeEngineInfo('fallback')
    const h = setup(a, fb)
    h.core.setRoute(demo)
    await flush()
    h.frames(10)
    await flush()
    h.frames(3)
    expect(h.engines).toEqual([[null, false], ['a', false], [null, false], ['fallback', true]])
    expect(a.liveEngines()).toHaveLength(0)
    expect(fb.log.filter((l) => l === 'render').length).toBeGreaterThan(0)
    expect(withoutResize(fb.log).slice(0, 2)).toEqual(['create', `setWorld:${routeSeed(demo)}`])
    expect(h.container.querySelectorAll('canvas')).toHaveLength(1)
  })

  it('falls back when the engine reports an error', async () => {
    const a = fakeEngineInfo('a')
    const fb = fakeEngineInfo('fallback')
    const h = setup(a, fb)
    await flush()
    a.engines[0].emit('error')
    await flush()
    expect(h.engines).toEqual([[null, false], ['a', false], [null, false], ['fallback', true]])
  })

  it('reports error when fallback fails', async () => {
    const a = fakeEngineInfo('a', { failCreate: true })
    const fb = fakeEngineInfo('fallback', { failCreate: true })
    const h = setup(a, fb)
    await flush()
    expect(h.statuses[h.statuses.length - 1]).toBe('error')
    expect(h.engines).toEqual([[null, false], [null, false], [null, false]])
    expect(h.core.stats.engineId).toBeNull()
    h.frames(3) // the ride state keeps running without an engine
  })

  it('falls back at most once', async () => {
    const a = fakeEngineInfo('a', { failCreate: true })
    const fb = fakeEngineInfo('fallback', { failRenderAfter: 1 })
    const h = setup(a, fb)
    h.core.setRoute(demo)
    await flush()
    h.frames(5)
    await flush()
    expect(a.loads).toBe(1)
    expect(fb.loads).toBe(1)
    expect(h.statuses[h.statuses.length - 1]).toBe('error')
    expect(fb.liveEngines()).toHaveLength(0)
  })

  it('a failed choice does not stop the user choosing the fallback engine or another one', async () => {
    const a = fakeEngineInfo('a', { failCreate: true })
    const fb = fakeEngineInfo('fallback')
    const c = fakeEngineInfo('c')
    const h = setup(a, fb)
    await flush()
    h.core.setEngine(c)
    await flush()
    expect(h.engines[h.engines.length - 1]).toEqual(['c', false])
    expect(h.core.stats.engineId).toBe('c')
  })
})

describe('engine calls outside render', () => {
  it('addChunk throws mid-ride: the fallback mounts and the ride goes on', async () => {
    const a = fakeEngineInfo('a', { failAddAfter: 5 })
    const fb = fakeEngineInfo('fallback')
    const h = setup(a, fb)
    h.core.setRoute(demo)
    await flush()
    h.frames(2)
    h.push({ distanceM: 1500 })
    h.frames(10) // streaming adds hit the throw
    await flush()
    expect(h.engines).toEqual([[null, false], ['a', false], [null, false], ['fallback', true]])
    expect(a.liveEngines()).toHaveLength(0)
    expect(h.container.querySelectorAll('canvas')).toHaveLength(1)
    // the replacement was replayed from the window, not from what the dead engine saw
    expect(fb.log.filter((l) => l.startsWith('add:')).length).toBe(h.core.stats.liveChunks)
    const z = fb.engines[0].lastFrame
    h.frames(5)
    expect(fb.engines[0].lastFrame!.rider.z).toBeLessThan(z ? z.rider.z : 0)
    expect(h.statuses[h.statuses.length - 1]).toBe('running')
  })

  it('setWorld throws in setRoute: falls back and nothing reaches the caller', async () => {
    const a = fakeEngineInfo('a', { failSetWorldAfter: 1 })
    const fb = fakeEngineInfo('fallback')
    const h = setup(a, fb)
    await flush()
    expect(() => h.core.setRoute(demo)).not.toThrow()
    await flush()
    h.frames(2)
    expect(h.engines).toEqual([[null, false], ['a', false], [null, false], ['fallback', true]])
    expect(fb.log).toContain(`setWorld:${routeSeed(demo)}`)
    expect(fb.log.filter((l) => l.startsWith('add:'))).toHaveLength(4)
    expect(() => h.core.setRoute(null)).not.toThrow()
  })

  it('the first fill throwing in setRoute is also contained', async () => {
    const a = fakeEngineInfo('a', { failAddAfter: 0 })
    const fb = fakeEngineInfo('fallback')
    const h = setup(a, fb)
    await flush()
    expect(() => h.core.setRoute(demo)).not.toThrow()
    await flush()
    expect(h.engines).toEqual([[null, false], ['a', false], [null, false], ['fallback', true]])
    expect(fb.log.filter((l) => l.startsWith('add:'))).toHaveLength(4)
  })

  it('a throw in the replay of the fallback itself ends in error', async () => {
    const h = setup(fakeEngineInfo('a', { failCreate: true }), fakeEngineInfo('fallback', { failAddAfter: 1 }))
    h.core.setRoute(demo)
    await flush()
    expect(h.statuses[h.statuses.length - 1]).toBe('error')
    expect(h.container.querySelectorAll('canvas')).toHaveLength(0)
  })
})

describe('context loss', () => {
  it('context restored recreates the engine', async () => {
    const a = fakeEngineInfo('a')
    const h = setup(a)
    h.core.setRoute(demo)
    await flush()
    h.frames(3)
    a.engines[0].emit('context-lost')
    expect(h.statuses[h.statuses.length - 1]).toBe('context-lost')
    const renders = a.log.filter((l) => l === 'render').length
    h.frames(5)
    expect(a.log.filter((l) => l === 'render')).toHaveLength(renders)
    a.engines[0].emit('context-restored')
    await flush()
    expect(a.engines).toHaveLength(2)
    expect(a.engines[0].disposed).toBe(true)
    expect(h.statuses[h.statuses.length - 1]).toBe('running')
    h.frames(1)
    expect(a.log.filter((l) => l === 'render')).toHaveLength(renders + 1)
    expect(a.log.slice(a.log.lastIndexOf('create')).filter((l) => l.startsWith('add:')).length).toBe(h.core.stats.liveChunks)
    expect(h.container.querySelectorAll('canvas')).toHaveLength(1)
  })

  it('keeps the window current while the engine is lost, so the restore has no gaps', async () => {
    const a = fakeEngineInfo('a')
    const h = setup(a)
    h.core.setRoute(demo)
    await flush()
    a.engines[0].emit('context-lost')
    h.push({ distanceM: 1500 })
    h.frames(3)
    a.engines[0].emit('context-restored')
    await flush()
    const adds = a.log.slice(a.log.lastIndexOf('create')).filter((l) => l.startsWith('add:'))
    expect(adds.length).toBe(h.core.stats.liveChunks)
    expect(adds).not.toContain('add:0')
  })

  it('ignores status from an engine that was already replaced', async () => {
    const a = fakeEngineInfo('a')
    const b = fakeEngineInfo('b')
    const h = setup(a)
    await flush()
    h.core.setEngine(b)
    await flush()
    a.engines[0].emit('context-lost')
    a.engines[0].emit('error')
    expect(h.statuses[h.statuses.length - 1]).toBe('running')
    expect(h.engines[h.engines.length - 1]).toEqual(['b', false])
  })
})

describe('superseded creates and choices', () => {
  it('an engine that reports an error while being created is never kept', async () => {
    const a = fakeEngineInfo('a', { emitOnCreate: 'error' })
    const fb = fakeEngineInfo('fallback')
    const h = setup(a, fb)
    h.core.setRoute(demo)
    await flush()
    h.frames(2)
    expect(a.engines).toHaveLength(1)
    expect(a.liveEngines()).toHaveLength(0)
    expect(fb.liveEngines()).toHaveLength(1)
    expect(h.container.querySelectorAll('canvas')).toHaveLength(1)
    expect(h.engines).toEqual([[null, false], [null, false], ['fallback', true]])
    expect(a.log.filter((l) => l === 'render')).toHaveLength(0)
  })

  it('a fallback that reports an error while being created ends in error, not running', async () => {
    const fb = fakeEngineInfo('fallback', { emitOnCreate: 'error' })
    const h = setup(fb, fb)
    await flush()
    h.frames(2)
    expect(fb.engines).toHaveLength(1)
    expect(fb.liveEngines()).toHaveLength(0)
    expect(h.statuses).toEqual(['loading', 'error'])
    expect(h.engines).toEqual([[null, false], [null, false]])
    expect(h.container.querySelectorAll('canvas')).toHaveLength(0)
    expect(fb.log.filter((l) => l === 'render')).toHaveLength(0)
  })

  it('an engine that loses its context while being created waits for the restore', async () => {
    const a = fakeEngineInfo('a', { emitOnCreate: 'context-lost' })
    const h = setup(a)
    await flush()
    h.frames(2)
    expect(a.log.filter((l) => l === 'render')).toHaveLength(0)
    expect(h.statuses[h.statuses.length - 1]).toBe('context-lost')
    expect(h.core.stats.engineId).toBeNull()
  })

  it('choosing the engine that is already running as the fallback does not remount it', async () => {
    const a = fakeEngineInfo('a', { failCreate: true })
    const fb = fakeEngineInfo('fallback')
    const h = setup(a, fb)
    h.core.setRoute(demo)
    await flush()
    h.frames(2)
    expect(fb.loads).toBe(1)
    h.core.setEngine(fb)
    await flush()
    expect(fb.loads).toBe(1)
    expect(fb.engines).toHaveLength(1)
    expect(h.engines[h.engines.length - 1]).toEqual(['fallback', false])
    // and a later context restore is no longer treated as a fallback
    fb.engines[0].emit('context-lost')
    fb.engines[0].emit('context-restored')
    await flush()
    expect(h.engines[h.engines.length - 1]).toEqual(['fallback', false])
  })

  it('stats.engineId is null while no engine is live', async () => {
    const a = fakeEngineInfo('a', { loadDelay: true })
    const h = setup(a)
    expect(h.core.stats.engineId).toBeNull()
    a.resolveLoad()
    await flush()
    expect(h.core.stats.engineId).toBe('a')
    a.engines[0].emit('context-lost')
    expect(h.core.stats.engineId).toBeNull()
  })
})

describe('frame state', () => {
  it('frame state matches M3 maths', async () => {
    const a = fakeEngineInfo('a')
    const h = setup(a, undefined, { status: 'riding', speedMs: 0, distanceM: 500 })
    h.core.setRoute(demo)
    await flush()
    const path = buildRoadPath(roadSourceFromRoute(demo))
    const node = roadAt(path, 500)
    const cam = makeChaseCameraStep()
    const init = initChaseCamera(node)
    cam.state.yawRad = init.yawRad
    cam.state.baseY = init.baseY
    for (let i = 0; i < 30; i++) {
      h.frames(1)
      stepChaseCamera(cam.state, node, i === 0 ? 0 : FRAME_MS / 1000, cam)
    }
    const f = a.engines[0].lastFrame!
    expect(f.rider).toMatchObject({ visible: true, x: node.x, y: node.y, z: node.z, headingRad: node.headingRad, gradePct: node.gradePct })
    expect(f.camera.x).toBeCloseTo(cam.view.position.x, 9)
    expect(f.camera.y).toBeCloseTo(cam.view.position.y, 9)
    expect(f.camera.z).toBeCloseTo(cam.view.position.z, 9)
    expect(f.camera.lookX).toBeCloseTo(cam.view.lookAt.x, 9)
    expect(f.camera.lookY).toBeCloseTo(cam.view.lookAt.y, 9)
    expect(f.camera.lookZ).toBeCloseTo(cam.view.lookAt.z, 9)
    expect(f.status).toBe('riding')
    expect(f.timeS).toBeCloseTo((29 * FRAME_MS) / 1000, 9)
  })

  it('shows no rider without a route and still renders', async () => {
    const a = fakeEngineInfo('a')
    const h = setup(a)
    await flush()
    h.frames(2)
    expect(a.engines[0].lastFrame!.rider.visible).toBe(false)
  })
})

describe('dispose', () => {
  it('dispose is idempotent and disposes the engine once', async () => {
    const a = fakeEngineInfo('a')
    const h = setup(a)
    h.core.setRoute(demo)
    await flush()
    h.core.dispose()
    h.core.dispose()
    expect(a.log.filter((l) => l === 'dispose')).toHaveLength(1)
    expect(h.container.querySelectorAll('canvas')).toHaveLength(0)
    const n = a.log.length
    h.frames(3)
    h.core.setRoute(other)
    h.core.setEngine(fakeEngineInfo('x'))
    await flush()
    expect(a.log).toHaveLength(n)
  })

  it('disposing while an engine loads never creates it', async () => {
    const a = fakeEngineInfo('a', { loadDelay: true })
    const h = setup(a)
    h.core.dispose()
    a.resolveLoad()
    await flush()
    expect(a.engines).toHaveLength(0)
    expect(h.container.querySelectorAll('canvas')).toHaveLength(0)
  })
})

describe('frame stats', () => {
  function statsSetup() {
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
    const env = manualLoopEnv()
    const source: WorldSource = {
      getSnapshot: () => ({ ...IDLE_SNAPSHOT, status: 'riding', speedMs: 10 }),
      subscribe: () => () => {},
      getCadenceRpm: () => 90,
    }
    let t = 0
    const calls: { fps: number; worstMs: number; engineId: string | null }[] = []
    const a = fakeEngineInfo('a')
    const core = createWorldCore({
      container: document.createElement('div'), source, engine: a, fallback: a, loopEnv: env, now: () => t,
      onStats: (s) => calls.push({ ...s }),
    })
    const frames = (n: number) => {
      for (let i = 0; i < n; i++) {
        t += FRAME_MS
        env.fire(t)
      }
    }
    return { core, calls, frames }
  }

  it('onStats is called once per simulated second, with the frame rate and the engine', async () => {
    const h = statsSetup()
    await new Promise<void>((resolve) => setTimeout(resolve, 0))
    h.core.setRoute(demo)
    h.frames(30)
    expect(h.calls).toHaveLength(0)
    h.frames(180) // 3.5 s in total
    expect(h.calls).toHaveLength(3)
    for (const c of h.calls) {
      expect(c.engineId).toBe('a')
      expect(c.fps).toBeGreaterThan(59)
      expect(c.fps).toBeLessThan(61)
      expect(c.worstMs).toBeLessThan(18)
    }
    h.core.dispose()
  })

  it('reports nothing before an engine is drawing', () => {
    const h = statsSetup()
    h.frames(200) // the engine is still loading: no render, no numbers
    expect(h.calls).toHaveLength(0)
    h.core.dispose()
  })
})

describe('themes', () => {
  it('hands the chosen theme to the engine; an unknown or missing one gets the engine default', async () => {
    const alt = fakeEngineInfo('a')
    setup(alt, undefined, {}, 'alt')
    const gone = fakeEngineInfo('b')
    setup(gone, undefined, {}, 'gone-theme')
    const none = fakeEngineInfo('c')
    setup(none)
    await flush()
    expect(alt.themeIds).toEqual(['alt'])
    expect(gone.themeIds).toEqual(['classic'])
    expect(none.themeIds).toEqual(['classic'])
  })

  it('a theme change remounts the same engine with a full chunk replay', async () => {
    const a = fakeEngineInfo('a')
    const h = setup(a)
    h.core.setRoute(demo)
    await flush()
    h.push({ distanceM: 900 })
    h.frames(30)
    const live = h.core.stats.liveChunks
    expect(live).toBeGreaterThan(3)
    a.log.length = 0
    h.core.setEngine(a, 'alt')
    await flush()
    expect(a.loads).toBe(2)
    expect(a.themeIds).toEqual(['classic', 'alt'])
    expect(a.liveEngines()).toHaveLength(1)
    expect(a.log.filter((l) => l.startsWith('add:'))).toHaveLength(live)
    expect(h.engines[h.engines.length - 1]).toEqual(['a', false])
  })

  it('the same theme (given, default, or an unknown id resolving to it) does not remount', async () => {
    const a = fakeEngineInfo('a')
    const h = setup(a, undefined, {}, 'alt')
    h.core.setRoute(demo)
    await flush()
    h.core.setEngine(a, 'alt')
    h.core.setEngine(a, 'alt')
    expect(a.loads).toBe(1)
    h.core.setEngine(a, 'classic')
    await flush()
    expect(a.loads).toBe(2)
    h.core.setEngine(a) // the default again
    h.core.setEngine(a, 'gone-theme') // resolves to the default
    await flush()
    expect(a.loads).toBe(2)
    expect(a.themeIds).toEqual(['alt', 'classic'])
  })

  it('a theme swap keeps motion and camera', async () => {
    const run = async (swap: boolean) => {
      const a = fakeEngineInfo('a')
      const h = setup(a)
      h.core.setRoute(demo)
      await flush()
      for (let i = 0; i < 300; i++) {
        h.push({ distanceM: (10 * (i + 1)) / 60 })
        h.frames(1)
      }
      if (swap) {
        h.core.setEngine(a, 'alt')
        await flush()
      }
      h.push({ distanceM: (10 * 301) / 60 })
      h.frames(1)
      return a.engines[swap ? 1 : 0].lastFrame!
    }
    const plain = await run(false)
    const swapped = await run(true)
    expect(swapped.rider.z).toBeLessThan(-40)
    for (const k of ['x', 'y', 'z', 'headingRad', 'pitchRad', 'leanRad', 'crankRad', 'wheelRad', 'speedMs'] as const) {
      expect(swapped.rider[k]).toBeCloseTo(plain.rider[k], 6)
    }
    for (const k of ['x', 'y', 'z', 'lookX', 'lookY', 'lookZ'] as const) expect(swapped.camera[k]).toBeCloseTo(plain.camera[k], 6)
    expect(swapped.timeS).toBeCloseTo(plain.timeS, 9)
  })

  it('the fallback runs with its own default theme when none is remembered, never the chosen engine\'s', async () => {
    const a = fakeEngineInfo('a', { failCreate: true })
    const fb = fakeEngineInfo('fallback', { themes: ['plain', 'alt'] })
    const h = setup(a, fb, {}, 'alt')
    h.core.setRoute(demo)
    await flush()
    expect(fb.themeIds).toEqual(['plain'])
    expect(h.engines[h.engines.length - 1]).toEqual(['fallback', true])
  })

  it('the fallback uses the theme remembered for it; an unknown remembered one gives its default', async () => {
    const remembered = fakeEngineInfo('fallback', { themes: ['plain', 'alt'] })
    const h = setup(fakeEngineInfo('a', { failCreate: true }), remembered, {}, undefined, (id) => (id === 'fallback' ? 'alt' : undefined))
    h.core.setRoute(demo)
    await flush()
    expect(remembered.themeIds).toEqual(['alt'])
    const unknown = fakeEngineInfo('fallback', { themes: ['plain', 'alt'] })
    setup(fakeEngineInfo('a', { failCreate: true }), unknown, {}, undefined, () => 'gone')
    await flush()
    expect(unknown.themeIds).toEqual(['plain'])
  })

  it('choosing the fallback engine with the theme it already runs does not remount it', async () => {
    const fb = fakeEngineInfo('fallback', { themes: ['plain', 'alt'] })
    const h = setup(fakeEngineInfo('a', { failCreate: true }), fb, {}, undefined, () => 'alt')
    h.core.setRoute(demo)
    await flush()
    h.core.setEngine(fb, 'alt')
    await flush()
    expect(fb.loads).toBe(1)
    expect(h.engines[h.engines.length - 1]).toEqual(['fallback', false])
  })

  it('choosing the running fallback engine with another theme remounts it; with the same theme it does not', async () => {
    const a = fakeEngineInfo('a', { failCreate: true })
    const fb = fakeEngineInfo('fallback')
    const h = setup(a, fb)
    h.core.setRoute(demo)
    await flush()
    h.core.setEngine(fb) // same engine, same (default) theme as the fallback runs
    await flush()
    expect(fb.loads).toBe(1)
    h.core.setEngine(fb, 'alt')
    await flush()
    expect(fb.loads).toBe(2)
    expect(fb.themeIds).toEqual(['classic', 'alt'])
    expect(h.engines[h.engines.length - 1]).toEqual(['fallback', false])
  })
})
