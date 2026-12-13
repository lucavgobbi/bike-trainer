import { Group, Mesh, Scene, type BufferGeometry, type Camera, type Object3D, type PerspectiveCamera } from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { IDLE_SNAPSHOT } from '../ride/rideStore'
import type { RideSnapshot } from '../ride/rideSession'
import { demoRoutePoints } from '../route/demo'
import { buildRoute } from '../route/profile'
import type { GpxPoint } from '../route/types'
import { createDisposalLedger } from './disposalLedger.test-util'
import type { LoopEnv } from './frameLoop'
import { createWorldView, type RendererLike, type WorldViewHandle } from './WorldView'
import type { WorldSource, WorldStatus } from './worldSource'

const demo = buildRoute('d', demoRoutePoints())

function fakeEnv() {
  let cb: ((t: number) => void) | null = null
  let visibility: (() => void) | null = null
  const env = {
    hidden: false,
    requestFrame: vi.fn((c: (t: number) => void) => {
      cb = c
      return 1
    }),
    cancelFrame: vi.fn(() => {
      cb = null
    }),
    isHidden: () => env.hidden,
    onVisibilityChange: (c: () => void) => {
      visibility = c
      return () => {
        visibility = null
      }
    },
    fire(t: number) {
      const c = cb
      cb = null
      c?.(t)
    },
    setHidden(h: boolean) {
      env.hidden = h
      visibility?.()
    },
  }
  return env satisfies LoopEnv & Record<string, unknown>
}

interface Harness {
  view: WorldViewHandle
  env: ReturnType<typeof fakeEnv>
  renderer: RendererLike & { render: ReturnType<typeof vi.fn>; dispose: ReturnType<typeof vi.fn>; forceContextLoss: ReturnType<typeof vi.fn> }
  container: HTMLElement
  statuses: WorldStatus[]
  scene: () => Scene
  camera: () => PerspectiveCamera
  /** Push a snapshot to the source and notify. */
  push(s: Partial<RideSnapshot>): void
  /** Advance the clock by ms and run a frame. */
  frame(ms: number): void
  readonly t: number
  notifies: number
  disconnect: ReturnType<typeof vi.fn>
}

function setup(): Harness {
  const disconnect = vi.fn()
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect = disconnect })
  const env = fakeEnv()
  const container = document.createElement('div')
  document.body.appendChild(container)
  const render = vi.fn<(scene: Scene, camera: Camera) => void>()
  const renderer = {
    domElement: document.createElement('canvas'),
    setPixelRatio: vi.fn(),
    setSize: vi.fn(),
    render,
    dispose: vi.fn(),
    forceContextLoss: vi.fn(),
  } as unknown as Harness['renderer']
  let snapshot: RideSnapshot = IDLE_SNAPSHOT
  let listener: (() => void) | null = null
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
  const statuses: WorldStatus[] = []
  const h: Harness = {
    env, renderer, container, statuses, notifies: 0, disconnect,
    view: undefined as unknown as WorldViewHandle,
    scene: () => render.mock.calls[render.mock.calls.length - 1][0] as Scene,
    camera: () => render.mock.calls[render.mock.calls.length - 1][1] as PerspectiveCamera,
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
  h.view = createWorldView({
    container, source, loopEnv: env, now: () => t, createRenderer: () => renderer, onStatus: (s) => statuses.push(s),
  })
  return h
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
function make() {
  live = setup()
  return live
}
afterEach(() => {
  live?.view.dispose()
  live = null
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
})

describe('WorldView', () => {
  it('renders the scene with the avatar and four chunks', () => {
    const h = make()
    h.view.setRoute(demo)
    for (let i = 0; i < 3; i++) h.frame(16.667)
    expect(h.renderer.render).toHaveBeenCalledTimes(3)
    const scenes = new Set(h.renderer.render.mock.calls.map((c) => c[0]))
    expect(scenes.size).toBe(1)
    expect(avatarOf(h.scene())).toBeDefined()
    expect(chunkGroups(h.scene())).toHaveLength(4)
    expect(h.view.stats.chunks?.live).toBe(4)
    const cam = h.camera()
    expect(finiteVec(cam.position)).toBe(true)
    expect([cam.quaternion.x, cam.quaternion.y, cam.quaternion.z, cam.quaternion.w].every(Number.isFinite)).toBe(true)
    expect(h.container.contains(h.renderer.domElement)).toBe(true)
  })

  it('moves smoothly end to end', () => {
    const h = make()
    h.push({ status: 'riding', speedMs: 10, distanceM: 0 })
    h.view.setRoute(demo)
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

  it.each(['paused', 'finished', 'idle'] as const)('stops the wheels and the distance when %s', (status) => {
    const h = make()
    h.push({ status: 'riding', speedMs: 10, distanceM: 100 })
    h.view.setRoute(demo)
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

  it('shows a new ride at once, with the camera 6 m behind', () => {
    const h = make()
    h.push({ status: 'riding', speedMs: 0, distanceM: 3000 })
    h.view.setRoute(demo)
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

  it('pauses while hidden and resumes at the latest snapshot', () => {
    const h = make()
    h.push({ status: 'riding', speedMs: 10, distanceM: 0 })
    h.view.setRoute(demo)
    h.frame(16.667)
    h.env.setHidden(true)
    const renders = h.renderer.render.mock.calls.length
    const requests = h.env.requestFrame.mock.calls.length
    for (let s = 1; s <= 120; s++) h.push({ distanceM: s * 2.5 })
    h.frame(30_000)
    expect(h.renderer.render.mock.calls.length).toBe(renders)
    expect(h.env.requestFrame.mock.calls.length).toBe(requests)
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

  it('handles context loss and render errors', () => {
    const h = make()
    h.view.setRoute(demo)
    h.frame(16.667)
    const lost = new Event('webglcontextlost', { cancelable: true })
    h.renderer.domElement.dispatchEvent(lost)
    expect(lost.defaultPrevented).toBe(true)
    expect(h.statuses).toEqual(['context-lost'])
    const renders = h.renderer.render.mock.calls.length
    h.frame(16.667)
    expect(h.renderer.render.mock.calls.length).toBe(renders)
    h.renderer.domElement.dispatchEvent(new Event('webglcontextrestored'))
    expect(h.statuses).toEqual(['context-lost', 'running'])
    h.frame(16.667)
    expect(h.renderer.render.mock.calls.length).toBe(renders + 1)
    h.renderer.render.mockImplementation(() => {
      throw new Error('boom')
    })
    h.frame(16.667)
    expect(h.statuses[h.statuses.length - 1]).toBe('error')
    const n = h.env.requestFrame.mock.calls.length
    h.frame(16.667)
    expect(h.env.requestFrame.mock.calls.length).toBe(n)
    h.renderer.domElement.dispatchEvent(new Event('webglcontextrestored'))
    expect(h.env.requestFrame.mock.calls.length).toBe(n)
  })

  it('streams the demo route with at most 7 live chunks of at most 5 meshes', () => {
    const h = make()
    h.push({ status: 'riding', speedMs: 10, distanceM: 0 })
    h.view.setRoute(demo)
    let maxLive = 0
    for (let d = 0; d <= 4000; d += 10) {
      h.push({ distanceM: d })
      h.frame(100)
      maxLive = Math.max(maxLive, h.view.stats.chunks!.live)
      for (const g of chunkGroups(h.scene())) expect(g.children.length).toBeLessThanOrEqual(5)
    }
    expect(maxLive).toBeLessThanOrEqual(7)
    expect(maxLive).toBeGreaterThan(3)
  })

  it('leaks nothing across a ride, a route change and dispose', () => {
    const h = make()
    const ledger = createDisposalLedger()
    h.push({ status: 'riding', speedMs: 10, distanceM: 0 })
    h.view.setRoute(demo)
    for (let d = 0; d <= 4000; d += 10) {
      h.push({ distanceM: d })
      h.frame(100)
      ledger.observe(h.scene())
    }
    const stats = h.view.stats.chunks!
    expect(stats.built).toBe(stats.disposed + stats.live)
    expect(ledger.geometryDisposeEvents()).toBe(ledger.geometriesDisposed())
    expect(ledger.geometriesDisposed()).toBeGreaterThan(0)
    expect(ledger.undisposedGeometries()).toBe(geometriesIn(h.scene()).size)
    const avatarGeometries = geometriesIn(avatarOf(h.scene())).size

    h.view.setRoute(buildRoute('other', demoRoutePoints()))
    expect(ledger.undisposedGeometries()).toBe(avatarGeometries)
    expect(ledger.materialDisposeEvents()).toBe(0)
    ledger.observe(h.scene())

    h.view.dispose()
    expect(ledger.undisposedGeometries()).toBe(0)
    expect(ledger.materialDisposeEvents()).toBe(ledger.materialsSeen)
    expect(ledger.materialsDisposed()).toBe(ledger.materialsSeen)
    expect(h.renderer.forceContextLoss).toHaveBeenCalledTimes(1)
    expect(h.renderer.dispose).toHaveBeenCalledTimes(1)
    expect(h.container.contains(h.renderer.domElement)).toBe(false)
    expect(h.disconnect).toHaveBeenCalledTimes(1)

    const geometryEvents = ledger.geometryDisposeEvents()
    const requests = h.env.requestFrame.mock.calls.length
    h.view.dispose()
    h.push({ distanceM: 5 })
    h.env.setHidden(true)
    h.env.setHidden(false)
    expect(ledger.geometryDisposeEvents()).toBe(geometryEvents)
    expect(h.renderer.dispose).toHaveBeenCalledTimes(1)
    expect(h.env.requestFrame.mock.calls.length).toBe(requests)
  })

  it('copes with awkward routes', () => {
    const north = (n: number) => demoRoutePoints().slice(0, n)
    const flat = demoRoutePoints().map((p): GpxPoint => ({ ...p, eleM: null }))
    const M = 111_320
    const hairpin: GpxPoint[] = [
      ...[0, 25, 50, 75, 100].map((z) => ({ lat: 51.5 + z / M, lon: -0.1, eleM: 10 })),
      { lat: 51.5 + 108 / M, lon: -0.1 + 4 / (M * 0.62), eleM: 10 },
      { lat: 51.5 + 100 / M, lon: -0.1 + 8 / (M * 0.62), eleM: 10 },
      ...[75, 50, 25, 0].map((z) => ({ lat: 51.5 + z / M, lon: -0.1 + 8 / (M * 0.62), eleM: 10 })),
    ]
    const routes = [buildRoute('short', north(5)), buildRoute('flat', flat), buildRoute('hairpin', hairpin)]
    expect(routes[1].hasElevation).toBe(false)
    const h = make()
    for (const r of routes) {
      h.view.setRoute(r)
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
    h.view.setRoute(null)
    expect(h.view.stats.chunks).toBeNull()
    expect(chunkGroups(h.scene())).toHaveLength(0)
    h.frame(16.667)
    expect(h.renderer.render).toHaveBeenCalled()
  })

  it('survives a garbage snapshot', () => {
    const h = make()
    h.view.setRoute(demo)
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

  it('builds the world once for the same route object', () => {
    const h = make()
    h.view.setRoute(demo)
    h.view.setRoute(demo)
    h.frame(16.667)
    expect(h.view.stats.chunks).toEqual({ built: 4, disposed: 0, live: 4 })
  })

  it('builds at most one chunk per frame after a jump', () => {
    const h = make()
    h.push({ status: 'riding', speedMs: 0, distanceM: 0 })
    h.view.setRoute(demo)
    h.frame(16.667)
    // a restart far down the road (e.g. a tab coming back): every wanted chunk is missing
    h.push({ distanceM: 3000 })
    h.env.setHidden(true)
    h.env.setHidden(false)
    let built = h.view.stats.chunks!.built
    let builtOnce = false
    for (let i = 0; i < 10; i++) {
      h.frame(16.667)
      const now = h.view.stats.chunks!.built
      expect(now - built).toBeLessThanOrEqual(1)
      builtOnce ||= now - built === 1
      built = now
    }
    expect(builtOnce).toBe(true)
    expect(h.view.stats.chunks!.live).toBeGreaterThanOrEqual(4)
    expect(avatarOf(h.scene()).position.z).toBeCloseTo(-3000, 1)
  })
})
