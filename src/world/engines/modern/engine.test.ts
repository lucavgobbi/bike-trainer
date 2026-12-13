import { Color, Fog, Group, Mesh, Scene, type Object3D, type PerspectiveCamera, type Texture } from 'three'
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

import { IDLE_SNAPSHOT } from '../../../ride/rideStore'
import type { RideSnapshot } from '../../../ride/rideSession'
import { demoRoutePoints } from '../../../route/demo'
import { buildRoute } from '../../../route/profile'
import { createDisposalLedger } from '../../disposalLedger.test-util'
import type { EngineInfo } from '../../engine'
import { manualLoopEnv } from '../../testing/parityScenario'
import { describeScene } from '../../testing/describeScene'
import { createWorldCore, type WorldCoreHandle } from '../../worldCore'
import type { WorldSource } from '../../worldSource'
import { buildRoadPath, roadSourceFromRoute } from '../../roadPath'
import { createFrameState } from '../../frameState'
import { createEngine } from './index'
import { waterfront } from './themes/waterfront'
import { SHADOW_TEXEL_M, SUN_OFFSET } from './lighting'
import { makeRenderer, recordingCanvas, type FakeRenderer } from './testing'

const demo = buildRoute('d', demoRoutePoints())
const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

interface Harness {
  core: WorldCoreHandle
  env: ReturnType<typeof manualLoopEnv>
  renderers: FakeRenderer[]
  container: HTMLElement
  push(s: Partial<RideSnapshot>): void
  frame(ms: number): void
  scene(): Scene
  camera(): PerspectiveCamera
}

async function setup(themeId = 'waterfront'): Promise<Harness> {
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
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
  const info: EngineInfo = {
    id: 'modern',
    name: 'Modern',
    description: 'test',
    themes: [
      { id: 'waterfront', name: 'Waterfront', description: 'test' },
      { id: 'countryside', name: 'Countryside', description: 'test' },
    ],
    defaultThemeId: 'waterfront',
    load: async () => ({
      createEngine: (opts) =>
        createEngine({
          ...opts,
          makeCanvas: recordingCanvas(),
          createRenderer: () => {
            const r = makeRenderer()
            renderers.push(r)
            return r
          },
        }),
    }),
  }
  const core = createWorldCore({ container, source, loopEnv: env, now: () => t, engine: info, themeId, fallback: info })
  await flush()
  const last = () => renderers[renderers.length - 1].render.mock.calls.at(-1)!
  return {
    core, env, renderers, container,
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
  }
}

const chunkGroups = (o: Object3D) => o.children.filter((c): c is Group => c instanceof Group && c.name.startsWith('chunk-'))
let live: Harness | null = null
const make = async (themeId?: string) => (live = await setup(themeId))
afterEach(() => {
  live?.core.dispose()
  live = null
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
})

describe('modern engine through the core', () => {
  it('configures the renderer, the shadow light and draws chunks and a rider', async () => {
    const h = await make()
    h.push({ status: 'riding', speedMs: 8, distanceM: 0 })
    h.core.setRoute(demo)
    for (let i = 0; i < 3; i++) h.frame(16.667)
    const r = h.renderers[0]
    expect(r.shadowMap.enabled).toBe(true)
    expect(r.shadowMap.type).toBe(1) // PCFShadowMap: PCFSoftShadowMap no longer exists in three 0.187
    expect(r.toneMapping).toBe(0) // NoToneMapping
    const scene = h.scene()
    expect(chunkGroups(scene)).toHaveLength(4)
    expect(scene.getObjectByName('rider')!.visible).toBe(true)
    expect(scene.getObjectByName('sky')).toBeDefined()
    expect(scene.fog).not.toBeNull()
    let castingLights = 0
    scene.traverse((o) => {
      if ((o as { castShadow?: boolean; isLight?: boolean }).isLight && o.castShadow) castingLights++
    })
    expect(castingLights).toBe(1)
    expect(h.container.contains(r.domElement)).toBe(true)
  })

  it('shadow camera follows the rider and the sky follows the camera', async () => {
    const h = await make()
    h.push({ status: 'riding', speedMs: 10, distanceM: 0 })
    h.core.setRoute(demo)
    for (const d of [0, 300, 900]) {
      h.push({ distanceM: d })
      for (let i = 0; i < 40; i++) h.frame(100)
      const scene = h.scene()
      const rider = scene.getObjectByName('rider')!.position
      const sun = scene.children.find((c) => (c as { isDirectionalLight?: boolean }).isDirectionalLight) as import('three').DirectionalLight
      // snapped to the shadow texel grid, so within one texel of the rider
      expect(Math.hypot(sun.target.position.x - rider.x, sun.target.position.y - rider.y, sun.target.position.z - rider.z)).toBeLessThan(
        SHADOW_TEXEL_M * 2,
      )
      expect(sun.position.x - sun.target.position.x).toBeCloseTo(SUN_OFFSET.x, 6)
      expect(sun.position.y - sun.target.position.y).toBeCloseTo(SUN_OFFSET.y, 6)
      expect(sun.position.z - sun.target.position.z).toBeCloseTo(SUN_OFFSET.z, 6)
      expect(scene.getObjectByName('sky')!.position.distanceTo(h.camera().position)).toBeLessThan(1e-6)
    }
  })

  it('at most 7 live chunks of at most 16 meshes (outlines included) on the demo route', async () => {
    const h = await make()
    h.push({ status: 'riding', speedMs: 10, distanceM: 0 })
    h.core.setRoute(demo)
    let maxLive = 0
    for (let d = 0; d <= 4000; d += 10) {
      h.push({ distanceM: d })
      h.frame(100)
      maxLive = Math.max(maxLive, h.core.stats.liveChunks)
      for (const g of chunkGroups(h.scene())) {
        let meshes = 0
        g.traverse((o) => o instanceof Mesh && meshes++)
        expect(meshes).toBeLessThanOrEqual(16)
      }
    }
    expect(maxLive).toBeLessThanOrEqual(7)
    expect(chunkGroups(h.scene()).length).toBe(h.core.stats.liveChunks)
  })

  it('leaks nothing across a ride, a route change and dispose', async () => {
    const h = await make()
    const ledger = createDisposalLedger()
    const textures = new Set<Texture>()
    let textureEvents = 0
    const observe = () => {
      ledger.observe(h.scene())
      h.scene().traverse((o) => {
        const mat = (o as Mesh).material as { map?: Texture | null; gradientMap?: Texture | null } | undefined
        for (const t of [mat?.map, mat?.gradientMap]) {
          if (t && !textures.has(t)) {
            textures.add(t)
            t.addEventListener('dispose', () => textureEvents++)
          }
        }
      })
    }
    h.push({ status: 'riding', speedMs: 10, distanceM: 0 })
    h.core.setRoute(demo)
    for (let d = 0; d <= 4000; d += 10) {
      h.push({ distanceM: d })
      h.frame(100)
      observe()
    }
    expect(ledger.geometriesDisposed()).toBeGreaterThan(0)
    expect(textures.size).toBe(6) // five maps and the toon gradient
    h.core.setRoute(buildRoute('other', demoRoutePoints()))
    expect(ledger.materialDisposeEvents()).toBe(0)
    expect(textureEvents).toBe(0)
    observe()
    const r = h.renderers[0]
    h.core.dispose()
    expect(ledger.undisposedGeometries()).toBe(0)
    expect(ledger.materialsDisposed()).toBe(ledger.materialsSeen)
    expect(textureEvents).toBe(textures.size)
    expect(r.forceContextLoss).toHaveBeenCalledTimes(1)
    expect(r.dispose).toHaveBeenCalledTimes(1)
    expect(h.container.contains(r.domElement)).toBe(false)
  })

  it('drives the water time from the frame by mutating the uniform in place', async () => {
    const h = await make()
    h.push({ status: 'riding', speedMs: 8, distanceM: 0 })
    h.core.setRoute(demo)
    h.frame(100)
    const water = h.scene().getObjectByName('water') as Mesh
    const uniform = (water.material as import('three').ShaderMaterial).uniforms.timeS
    const t0 = uniform.value
    for (let i = 0; i < 10; i++) h.frame(100)
    const after = (h.scene().getObjectByName('water') as Mesh).material as import('three').ShaderMaterial
    expect(after.uniforms.timeS).toBe(uniform)
    expect(uniform.value).toBeGreaterThan(t0)
  })

  it('anisotropy is set on the ground textures, capped at 8', async () => {
    const h = await make()
    h.push({ status: 'riding', speedMs: 8, distanceM: 0 })
    h.core.setRoute(demo)
    h.frame(100)
    const mapOf = (name: string) => ((h.scene().getObjectByName(name) as Mesh).material as unknown as { map: Texture }).map
    for (const name of ['road', 'ground', 'promenade']) expect(mapOf(name).anisotropy).toBe(8) // the fake renderer allows 16
  })

  it('clears the fog with the world', async () => {
    const h = await make()
    h.core.setRoute(demo)
    h.frame(100)
    expect(h.scene().fog).not.toBeNull()
    h.core.setRoute(null)
    h.frame(100)
    expect(h.scene().fog).toBeNull()
  })

  it('the shadow box follows the camera target while there is no rider', async () => {
    const h = await make()
    h.core.setRoute(null)
    h.frame(100)
    const scene = h.scene()
    const sun = scene.children.find((c) => (c as { isDirectionalLight?: boolean }).isDirectionalLight) as import('three').DirectionalLight
    const cam = h.camera().position
    expect(Math.hypot(sun.target.position.x - cam.x, sun.target.position.z - cam.z)).toBeLessThan(20)
  })

  it('same layout gives the same scene description', async () => {
    const run = async () => {
      const h = await setup()
      h.push({ status: 'riding', speedMs: 8, distanceM: 120 })
      h.core.setRoute(demo)
      for (let i = 0; i < 5; i++) h.frame(16.667)
      const d = describeScene(h.scene(), h.camera())
      h.core.dispose()
      return d
    }
    const a = await run()
    const b = await run()
    expect(a.chunks.length).toBe(4)
    expect(a).toEqual(b)
  })

  it('constructs no Vector3 per frame after warm-up', async () => {
    const h = await make()
    h.push({ status: 'riding', speedMs: 10, distanceM: 0 })
    h.core.setRoute(demo)
    for (let i = 0; i < 20; i++) h.frame(16.667)
    const before = counter.vector3
    for (let i = 0; i < 100; i++) h.frame(16.667)
    expect(counter.vector3 - before).toBe(0)
  })
})

describe('countryside theme through the engine', () => {
  const ride = async () => {
    const h = await make('countryside')
    h.push({ status: 'riding', speedMs: 10, distanceM: 0 })
    h.core.setRoute(demo)
    return h
  }

  it('draws its own scenery: fields, no water, at most 16 meshes per chunk (outlines included)', async () => {
    const h = await ride()
    const names = new Set<string>()
    for (let d = 0; d <= 4000; d += 10) {
      h.push({ distanceM: d })
      h.frame(100)
      for (const g of chunkGroups(h.scene())) {
        let meshes = 0
        g.traverse((o) => {
          if (o instanceof Mesh) {
            meshes++
            names.add(o.name)
          }
        })
        expect(meshes).toBeLessThanOrEqual(16)
      }
    }
    expect(names.has('fields')).toBe(true)
    expect(names.has('animals')).toBe(true)
    expect(names.has('turbines')).toBe(true)
    expect(names.has('water')).toBe(false)
    expect(names.has('buildings')).toBe(false)
    expect(h.core.stats.liveChunks).toBeLessThanOrEqual(7)
  })

  it('leaks nothing across a ride, a route change and dispose', async () => {
    const h = await ride()
    const ledger = createDisposalLedger()
    const textures = new Set<Texture>()
    let textureEvents = 0
    const observe = () => {
      ledger.observe(h.scene())
      h.scene().traverse((o) => {
        const mat = (o as Mesh).material as { map?: Texture | null; gradientMap?: Texture | null } | undefined
        for (const t of [mat?.map, mat?.gradientMap]) {
          if (t && !textures.has(t)) {
            textures.add(t)
            t.addEventListener('dispose', () => textureEvents++)
          }
        }
      })
    }
    for (let d = 0; d <= 4000; d += 10) {
      h.push({ distanceM: d })
      h.frame(100)
      observe()
    }
    expect(ledger.geometriesDisposed()).toBeGreaterThan(0)
    expect(textures.size).toBe(5) // road, grass, field rows, paint and the toon gradient
    h.core.setRoute(buildRoute('other', demoRoutePoints()))
    expect(ledger.materialDisposeEvents()).toBe(0)
    expect(textureEvents).toBe(0)
    observe()
    h.core.dispose()
    expect(ledger.undisposedGeometries()).toBe(0)
    expect(ledger.materialsDisposed()).toBe(ledger.materialsSeen)
    expect(textureEvents).toBe(textures.size)
  })

  it('constructs no Vector3 per frame after warm-up (animals and turbines move in the shader)', async () => {
    const h = await ride()
    for (let i = 0; i < 20; i++) h.frame(16.667)
    const before = counter.vector3
    for (let i = 0; i < 100; i++) h.frame(16.667)
    expect(counter.vector3 - before).toBe(0)
  })

  it('the same route draws the same scene twice', async () => {
    const a = await ride()
    a.push({ distanceM: 900 })
    for (let i = 0; i < 30; i++) a.frame(100)
    const first = describeScene(a.scene(), a.camera())
    a.core.dispose()
    const b = await ride()
    b.push({ distanceM: 900 })
    for (let i = 0; i < 30; i++) b.frame(100)
    expect(describeScene(b.scene(), b.camera())).toEqual(first)
  })
})

describe('createEngine', () => {
  const baseOpts = () => ({ container: document.createElement('div'), onStatus: () => {}, themeId: 'waterfront', makeCanvas: recordingCanvas() })

  it.each(['no-such-theme', 'constructor', 'toString', '__proto__'])('an unknown theme id %s draws the default theme: its sky and fog', (themeId) => {
    const opts = baseOpts()
    const renderer = makeRenderer()
    const engine = createEngine({ ...opts, themeId, createRenderer: () => renderer })
    engine.setWorld({ path: buildRoadPath(roadSourceFromRoute(demo)), seed: 5 })
    engine.render(createFrameState())
    const scene = renderer.render.mock.calls[0][0] as Scene
    expect((scene.background as Color).getHex()).toBe(waterfront.sky.horizon)
    const fog = scene.fog as Fog
    expect([fog.near, fog.far, fog.color.getHex()]).toEqual([waterfront.fogNear, waterfront.fogFar, waterfront.sky.horizon])
    engine.dispose()
  })

  it('throws when there is no renderer, leaving the container empty', () => {
    const opts = baseOpts()
    expect(() =>
      createEngine({ ...opts, createRenderer: () => { throw new Error('no context') } }),
    ).toThrow('no context')
    expect(opts.container.children).toHaveLength(0)
  })

  it('releases the renderer when setup after it throws', () => {
    const opts = baseOpts()
    opts.container.appendChild = () => {
      throw new Error('boom')
    }
    const r = makeRenderer()
    expect(() => createEngine({ ...opts, createRenderer: () => r })).toThrow('boom')
    expect(r.forceContextLoss).toHaveBeenCalledTimes(1)
    expect(r.dispose).toHaveBeenCalledTimes(1)
    expect(r.domElement.isConnected).toBe(false)
  })

  it('releases the renderer when texture generation throws', () => {
    const r = makeRenderer()
    const opts = { ...baseOpts(), makeCanvas: () => ({ width: 1, height: 1, getContext: () => null }) as unknown as HTMLCanvasElement }
    expect(() => createEngine({ ...opts, createRenderer: () => r })).toThrow(/2D canvas/)
    expect(r.forceContextLoss).toHaveBeenCalledTimes(1)
    expect(r.dispose).toHaveBeenCalledTimes(1)
  })

  it('maps context events to onStatus and dispose is idempotent', () => {
    const opts = baseOpts()
    const statuses: string[] = []
    const r = makeRenderer()
    const engine = createEngine({ ...opts, onStatus: (s) => statuses.push(s), createRenderer: () => r })
    r.domElement.dispatchEvent(new Event('webglcontextlost', { cancelable: true }))
    r.domElement.dispatchEvent(new Event('webglcontextrestored'))
    expect(statuses).toEqual(['context-lost', 'context-restored'])
    engine.dispose()
    engine.dispose()
    expect(r.dispose).toHaveBeenCalledTimes(1)
    expect(opts.container.contains(r.domElement)).toBe(false)
  })
})
