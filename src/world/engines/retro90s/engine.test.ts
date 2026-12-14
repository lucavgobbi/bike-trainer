import { Color, Fog, Group, Mesh, Scene, type BufferGeometry, type Camera, type Object3D, type PerspectiveCamera } from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { IDLE_SNAPSHOT } from '../../../ride/rideStore'
import type { RideSnapshot } from '../../../ride/rideSession'
import { demoRoutePoints } from '../../../route/demo'
import { buildRoute } from '../../../route/profile'
import type { GpxPoint } from '../../../route/types'
import { createDisposalLedger } from '../../disposalLedger.test-util'
import { manualLoopEnv } from '../../testing/parityScenario'
import { retroEngineInfo } from '../../testing/retroCore'
import { createWorldCore, type WorldCoreHandle, type WorldStatus } from '../../worldCore'
import type { WorldSource } from '../../worldSource'
import { buildRoadPath, roadSourceFromRoute } from '../../roadPath'
import { createFrameState } from '../../frameState'
import { createEngine, type RendererLike } from './index'
import { waterfront } from './themes/waterfront'

const demo = buildRoute('d', demoRoutePoints())
const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

type FakeRenderer = RendererLike & {
  render: ReturnType<typeof vi.fn>
  dispose: ReturnType<typeof vi.fn>
  forceContextLoss: ReturnType<typeof vi.fn>
}
const makeRenderer = (): FakeRenderer => ({
  domElement: document.createElement('canvas'),
  setPixelRatio: vi.fn<(ratio: number) => void>(),
  setSize: vi.fn<(w: number, h: number) => void>(),
  render: vi.fn<(scene: Scene, camera: Camera) => void>(),
  dispose: vi.fn<() => void>(),
  forceContextLoss: vi.fn<() => void>(),
}) as unknown as FakeRenderer

interface Harness {
  core: WorldCoreHandle
  env: ReturnType<typeof manualLoopEnv>
  renderers: FakeRenderer[]
  container: HTMLElement
  statuses: WorldStatus[]
  push(s: Partial<RideSnapshot>): void
  frame(ms: number): void
  scene(): Scene
  camera(): PerspectiveCamera
  disconnect: ReturnType<typeof vi.fn>
  readonly t: number
}

async function setup(): Promise<Harness> {
  const disconnect = vi.fn<() => void>()
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect = disconnect })
  const env = manualLoopEnv()
  const container = document.createElement('div')
  document.body.appendChild(container)
  let snapshot: RideSnapshot = IDLE_SNAPSHOT
  let listener: (() => void) | null = null as (() => void) | null
  const source: WorldSource = {
    getSnapshot: () => snapshot,
    subscribe: (cb) => {
      listener = cb
      return () => {
        listener = null
      }
    },
    getCadenceRpm: () => 80,
  }
  let t = 0
  const renderers: FakeRenderer[] = []
  const statuses: WorldStatus[] = []
  const info = retroEngineInfo(() => {
    const r = makeRenderer()
    renderers.push(r)
    return r
  })
  const core = createWorldCore({
    container, source, loopEnv: env, now: () => t, engine: info, fallback: info, onStatus: (s) => statuses.push(s),
  })
  await flush()
  const last = () => renderers[renderers.length - 1].render.mock.calls.at(-1)!
  return {
    core, env, renderers, container, statuses, disconnect,
    scene: () => last()[0] as Scene,
    camera: () => last()[1] as PerspectiveCamera,
    push(s) {
      snapshot = { ...snapshot, ...s }
      listener?.()
    },
    frame(ms) {
      t += ms
      env.fire(t)
    },
    get t() {
      return t
    },
  }
}

const chunkGroups = (o: Object3D) => o.children.filter((c): c is Group => c instanceof Group && c.name.startsWith('chunk-'))
const avatarOf = (scene: Scene) => scene.children.find((c) => c instanceof Group && !c.name.startsWith('chunk-')) as Group
const finiteVec = (v: { x: number; y: number; z: number }) => [v.x, v.y, v.z].every(Number.isFinite)
const geometriesIn = (root: Object3D) => {
  const set = new Set<BufferGeometry>()
  root.traverse((o) => o instanceof Mesh && set.add(o.geometry))
  return set
}

let live: Harness | null = null
const make = async () => (live = await setup())
afterEach(() => {
  live?.core.dispose()
  live = null
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
})

describe('90s engine through the core', () => {
  it('renders the scene with the avatar and four chunks', async () => {
    const h = await make()
    h.core.setRoute(demo)
    for (let i = 0; i < 3; i++) h.frame(16.667)
    const r = h.renderers[0]
    expect(r.render).toHaveBeenCalledTimes(3)
    expect(new Set(r.render.mock.calls.map((c) => c[0])).size).toBe(1)
    expect(avatarOf(h.scene())).toBeDefined()
    expect(chunkGroups(h.scene())).toHaveLength(4)
    expect(h.core.stats.liveChunks).toBe(4)
    expect(finiteVec(h.camera().position)).toBe(true)
    expect(h.container.contains(r.domElement)).toBe(true)
    expect(r.setPixelRatio).toHaveBeenCalled()
  })

  it('draws the theme sky and fog, and no rider without a route', async () => {
    const h = await make()
    h.frame(16.667)
    expect(avatarOf(h.scene()).visible).toBe(false)
    h.core.setRoute(demo)
    h.frame(16.667)
    const scene = h.scene()
    expect(scene.background).toMatchObject({ r: expect.any(Number) })
    expect(scene.fog).not.toBeNull()
    expect(avatarOf(scene).visible).toBe(true)
    h.core.setRoute(null)
    h.frame(16.667)
    expect(avatarOf(h.scene()).visible).toBe(false)
    expect(chunkGroups(h.scene())).toHaveLength(0)
  })

  it('moves smoothly end to end', async () => {
    const h = await make()
    h.push({ status: 'riding', speedMs: 10, distanceM: 0 })
    h.core.setRoute(demo)
    const zs: number[] = []
    const cams: { x: number; y: number; z: number }[] = []
    let nextSnap = 250
    for (let k = 1; k <= 600; k++) {
      const t = k * (1000 / 60)
      if (t >= nextSnap) {
        h.push({ distanceM: (nextSnap / 1000) * 10 })
        nextSnap += 250
      }
      h.frame(1000 / 60 - (h.t - (k - 1) * (1000 / 60)))
      zs.push(avatarOf(h.scene()).position.z)
      cams.push(h.camera().position.clone())
    }
    for (let i = 1; i < zs.length; i++) expect(zs[i]).toBeLessThanOrEqual(zs[i - 1] + 1e-9)
    for (let i = 31; i < zs.length; i++) expect(Math.abs(zs[i - 1] - zs[i] - 1 / 6)).toBeLessThan(0.01)
    for (let i = 1; i < cams.length; i++) {
      expect(Math.hypot(cams[i].x - cams[i - 1].x, cams[i].y - cams[i - 1].y, cams[i].z - cams[i - 1].z)).toBeLessThan(0.3)
    }
  })

  it.each(['paused', 'finished', 'idle'] as const)('stops the wheels and the distance when %s', async (status) => {
    const h = await make()
    h.push({ status: 'riding', speedMs: 10, distanceM: 100 })
    h.core.setRoute(demo)
    for (let i = 0; i < 30; i++) h.frame(16.667)
    h.push({ status, speedMs: 10, distanceM: 100 })
    for (let i = 0; i < 90; i++) h.frame(16.667)
    const wheel = () => avatarOf(h.scene()).getObjectByName('wheelFront')!.rotation.x
    const z = () => avatarOf(h.scene()).position.z
    const w0 = wheel()
    const z0 = z()
    for (let i = 0; i < 30; i++) h.frame(16.667)
    expect(wheel()).toBe(w0)
    expect(z()).toBeCloseTo(z0, 6)
  })

  it('shows a new ride at once, with the camera 6 m behind', async () => {
    const h = await make()
    h.push({ status: 'riding', speedMs: 0, distanceM: 3000 })
    h.core.setRoute(demo)
    h.frame(16.667)
    h.frame(16.667)
    expect(avatarOf(h.scene()).position.z).toBeCloseTo(-3000, 1)
    h.push(IDLE_SNAPSHOT)
    h.frame(16.667)
    const rider = avatarOf(h.scene()).position
    const cam = h.camera().position
    expect(rider.z).toBeCloseTo(0, 3)
    expect(Math.hypot(cam.x - rider.x, cam.z - rider.z)).toBeCloseTo(6, 6)
  })

  it('pauses while hidden and resumes at the latest snapshot', async () => {
    const h = await make()
    h.push({ status: 'riding', speedMs: 10, distanceM: 0 })
    h.core.setRoute(demo)
    h.frame(16.667)
    h.env.setHidden(true)
    const renders = h.renderers[0].render.mock.calls.length
    const requests = h.env.requests
    for (let s = 1; s <= 120; s++) h.push({ distanceM: s * 2.5 })
    h.frame(30_000)
    expect(h.renderers[0].render.mock.calls.length).toBe(renders)
    expect(h.env.requests).toBe(requests)
    h.push({ distanceM: 300 })
    h.env.setHidden(false)
    h.frame(16.667)
    expect(avatarOf(h.scene()).position.z).toBeCloseTo(-300, 1)
    const z1 = avatarOf(h.scene()).position.z
    h.frame(16.667)
    h.frame(16.667)
    const z2 = avatarOf(h.scene()).position.z
    expect(z1 - z2).toBeLessThan(0.4)
    expect(z1 - z2).toBeGreaterThan(0)
  })

  it('at most 7 live chunks of at most 5 meshes on the demo route', async () => {
    const h = await make()
    h.push({ status: 'riding', speedMs: 10, distanceM: 0 })
    h.core.setRoute(demo)
    let maxLive = 0
    for (let d = 0; d <= 4000; d += 10) {
      h.push({ distanceM: d })
      h.frame(100)
      maxLive = Math.max(maxLive, h.core.stats.liveChunks)
      for (const g of chunkGroups(h.scene())) expect(g.children.length).toBeLessThanOrEqual(5)
    }
    expect(maxLive).toBeLessThanOrEqual(7)
    expect(maxLive).toBeGreaterThan(3)
    expect(chunkGroups(h.scene()).length).toBe(h.core.stats.liveChunks)
  })

  it('leaks nothing across a ride, a route change and dispose', async () => {
    const h = await make()
    const ledger = createDisposalLedger()
    h.push({ status: 'riding', speedMs: 10, distanceM: 0 })
    h.core.setRoute(demo)
    for (let d = 0; d <= 4000; d += 10) {
      h.push({ distanceM: d })
      h.frame(100)
      ledger.observe(h.scene())
    }
    expect(ledger.geometryDisposeEvents()).toBe(ledger.geometriesDisposed())
    expect(ledger.geometriesDisposed()).toBeGreaterThan(0)
    expect(ledger.undisposedGeometries()).toBe(geometriesIn(h.scene()).size)
    const avatarGeometries = geometriesIn(avatarOf(h.scene())).size

    h.core.setRoute(buildRoute('other', demoRoutePoints()))
    expect(ledger.undisposedGeometries()).toBe(avatarGeometries)
    expect(ledger.materialDisposeEvents()).toBe(0)
    ledger.observe(h.scene())

    const r = h.renderers[0]
    h.core.dispose()
    expect(ledger.undisposedGeometries()).toBe(0)
    expect(ledger.materialDisposeEvents()).toBe(ledger.materialsSeen)
    expect(ledger.materialsDisposed()).toBe(ledger.materialsSeen)
    expect(r.forceContextLoss).toHaveBeenCalledTimes(1)
    expect(r.dispose).toHaveBeenCalledTimes(1)
    expect(h.container.contains(r.domElement)).toBe(false)
    expect(h.disconnect).toHaveBeenCalledTimes(1)

    const events = ledger.geometryDisposeEvents()
    const requests = h.env.requests
    h.core.dispose()
    h.push({ distanceM: 5 })
    h.env.setHidden(true)
    h.env.setHidden(false)
    expect(ledger.geometryDisposeEvents()).toBe(events)
    expect(r.dispose).toHaveBeenCalledTimes(1)
    expect(h.env.requests).toBe(requests)
  })

  it('copes with awkward routes', async () => {
    const north = (n: number) => demoRoutePoints().slice(0, n)
    const flat = demoRoutePoints().map((p): GpxPoint => ({ lat: p.lat, lon: p.lon, eleM: null }))
    const M = 111_320
    const hairpin: GpxPoint[] = [
      ...[0, 25, 50, 75, 100].map((z) => ({ lat: 51.5 + z / M, lon: -0.1, eleM: 10 })),
      { lat: 51.5 + 108 / M, lon: -0.1 + 4 / (M * 0.62), eleM: 10 },
      { lat: 51.5 + 100 / M, lon: -0.1 + 8 / (M * 0.62), eleM: 10 },
      ...[75, 50, 25, 0].map((z) => ({ lat: 51.5 + z / M, lon: -0.1 + 8 / (M * 0.62), eleM: 10 })),
    ]
    const routes = [buildRoute('short', north(5)), buildRoute('flat', flat), buildRoute('hairpin', hairpin)]
    expect(routes[1].hasElevation).toBe(false)
    const h = await make()
    for (const r of routes) {
      h.core.setRoute(r)
      h.push({ status: 'riding', speedMs: 8, distanceM: 0 })
      for (let k = 1; k <= 120; k++) {
        h.push({ distanceM: Math.min(k * 1.5, r.lengthM) })
        h.frame(100)
        expect(finiteVec(h.camera().position)).toBe(true)
        const a = avatarOf(h.scene())
        expect(finiteVec(a.position)).toBe(true)
        expect([a.rotation.x, a.rotation.y, a.rotation.z].every(Number.isFinite)).toBe(true)
      }
    }
    h.core.setRoute(null)
    expect(chunkGroups(h.scene())).toHaveLength(0)
    h.frame(16.667)
    expect(h.renderers[0].render).toHaveBeenCalled()
  })

  it('survives a garbage snapshot', async () => {
    const h = await make()
    h.core.setRoute(demo)
    h.push({ status: 'riding', speedMs: 10, distanceM: 50 })
    h.frame(16.667)
    h.push({ distanceM: NaN, speedMs: NaN, gradePct: NaN })
    for (let i = 0; i < 5; i++) h.frame(16.667)
    expect(finiteVec(h.camera().position)).toBe(true)
    const a = avatarOf(h.scene())
    a.updateMatrixWorld(true)
    expect(a.matrixWorld.elements.every(Number.isFinite)).toBe(true)
    expect(h.camera().matrixWorld.elements.every(Number.isFinite)).toBe(true)
  })

  it('context events reach the core, which restarts the engine with a full replay', async () => {
    const h = await make()
    h.core.setRoute(demo)
    h.frame(16.667)
    const first = h.renderers[0]
    const lost = new Event('webglcontextlost', { cancelable: true })
    first.domElement.dispatchEvent(lost)
    expect(lost.defaultPrevented).toBe(true)
    expect(h.statuses[h.statuses.length - 1]).toBe('context-lost')
    const renders = first.render.mock.calls.length
    h.frame(16.667)
    expect(first.render.mock.calls.length).toBe(renders)
    first.domElement.dispatchEvent(new Event('webglcontextrestored'))
    await flush()
    expect(h.renderers).toHaveLength(2)
    expect(first.dispose).toHaveBeenCalledTimes(1)
    expect(h.statuses[h.statuses.length - 1]).toBe('running')
    h.frame(16.667)
    expect(h.renderers[1].render).toHaveBeenCalledTimes(1)
    expect(chunkGroups(h.scene())).toHaveLength(4)
    expect(h.container.querySelectorAll('canvas')).toHaveLength(1)
  })

  it('a render error falls back, here to the same engine, which reports error when it fails too', async () => {
    const h = await make()
    h.core.setRoute(demo)
    h.frame(16.667)
    h.renderers[0].render.mockImplementation(() => {
      throw new Error('boom')
    })
    h.frame(16.667)
    await flush()
    expect(h.statuses[h.statuses.length - 1]).toBe('error')
    const n = h.env.requests
    h.frame(16.667)
    expect(h.env.requests).toBeGreaterThanOrEqual(n) // the ride state keeps running without a view
    expect(h.renderers[0].dispose).toHaveBeenCalledTimes(1)
  })
})

describe('createEngine', () => {
  it('throws when there is no renderer, leaving the container empty', () => {
    const container = document.createElement('div')
    expect(() =>
      createEngine({
        container,
        themeId: 'waterfront',
        onStatus: () => {},
        createRenderer: () => {
          throw new Error('no context')
        },
      }),
    ).toThrow('no context')
    expect(container.children).toHaveLength(0)
  })

  it('releases the renderer when setup after it throws', () => {
    const container = document.createElement('div')
    container.appendChild = () => {
      throw new Error('boom')
    }
    const r = makeRenderer()
    expect(() => createEngine({ container, themeId: 'waterfront', onStatus: () => {}, createRenderer: () => r })).toThrow('boom')
    expect(r.forceContextLoss).toHaveBeenCalledTimes(1)
    expect(r.dispose).toHaveBeenCalledTimes(1)
    expect(r.domElement.isConnected).toBe(false)
  })

  it.each(['no-such-theme', 'constructor', 'toString', '__proto__'])('an unknown theme id %s draws the default theme: its sky and fog', (themeId) => {
    const container = document.createElement('div')
    const r = makeRenderer()
    const engine = createEngine({ container, themeId, onStatus: () => {}, createRenderer: () => r })
    engine.setWorld({ path: buildRoadPath(roadSourceFromRoute(buildRoute('d', demoRoutePoints()))), seed: 5 })
    engine.render(createFrameState())
    const scene = (r.render as unknown as { mock: { calls: [Scene][] } }).mock.calls[0][0]
    expect((scene.background as Color).getHex()).toBe(waterfront.palette.sky)
    const fog = scene.fog as Fog
    expect([fog.near, fog.far, fog.color.getHex()]).toEqual([waterfront.fogNear, waterfront.fogFar, waterfront.palette.fog])
    engine.dispose()
  })

  it('dispose is idempotent and removes the canvas', () => {
    const container = document.createElement('div')
    const r = makeRenderer()
    const engine = createEngine({ container, themeId: 'waterfront', onStatus: () => {}, createRenderer: () => r })
    expect(container.contains(r.domElement)).toBe(true)
    engine.dispose()
    engine.dispose()
    expect(r.dispose).toHaveBeenCalledTimes(1)
    expect(container.contains(r.domElement)).toBe(false)
  })
})
