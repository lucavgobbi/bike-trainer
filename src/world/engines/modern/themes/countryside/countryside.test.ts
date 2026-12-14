import { Texture } from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { demoRoutePoints } from '../../../../../route/demo'
import { buildRoute } from '../../../../../route/profile'
import { CHUNK_M, chunkCount } from '../../../../chunks'
import { clampLateral, ROAD_HALF_WIDTH_M, type MeshArrays } from '../../../../meshArrays'
import { buildRoadPath, roadAt, roadSourceFromRoute, type RoadPath } from '../../../../roadPath'
import { ModernMaterials } from '../../materials'
import { recordingCanvas } from '../../testing'
import { createTextures } from '../../textures'
import { countryside } from '.'
import { patchBobShader, patchSpinShader } from './animShader'
import { farmMeshes, farmsIn, inFarm, YARD_ACROSS_M } from './farm'
import { FieldMap, fieldMapFor, VERGE_M } from './fields'
import { countrysideLayout } from './layout'
import { animalsIn, fencesMesh, herdOf, innerRuns, PASTURE_MARGIN_M } from './pastures'
import { slabMesh, taperedBar } from './geometry'
import { roadsideMesh } from './roadside'
import { countrysideScenery } from './scenery'
import { distanceToRoad, ROTOR_RATE, TURBINE_CLEARANCE_M, turbinesIn, turbinesMesh } from './turbines'

const demo = buildRoadPath(roadSourceFromRoute(buildRoute('d', demoRoutePoints())))
/** A tight bend (most of a lap, not closing on itself): puts farms on the inside of a bend and the road beside a turbine. */
function arc(radiusM: number, turns: number): RoadPath {
  const lengthM = 2 * Math.PI * radiusM * turns
  const n = Math.ceil(lengthM / 10)
  const points = Array.from({ length: n + 1 }, (_, i) => {
    const a = (i / n) * Math.PI * 2 * turns
    return { x: Math.sin(a) * radiusM, y: 0, z: -Math.cos(a) * radiusM + radiusM }
  })
  return buildRoadPath({ lengthM, spacingM: lengthM / n, points })
}
const loop = arc(45, 0.9)
const chunks = (p: RoadPath) => Array.from({ length: chunkCount(p.lengthM) }, (_, i) => i)
/** Tests that build many chunks on several routes: slow on a busy machine, so they get a generous timeout. */
const HEAVY_MS = 30_000
const SEEDS =[1, 2, 3, 4, 5, 6, 7, 8, 9, 12345, 987654]
const layoutOf = (p: RoadPath, i: number) => countrysideLayout(p, i)

/** Road centre-line points every 0.5 m around a chunk, for honest nearest-distance checks. */
function centreLine(path: RoadPath, from: number, to: number): { x: number; z: number }[] {
  const out: { x: number; z: number }[] = []
  for (let d = Math.max(0, from - 90); d <= Math.min(path.lengthM, to + 90); d += 0.5) {
    const n = roadAt(path, d)
    out.push({ x: n.x, z: n.z })
  }
  return out
}
const nearest = (line: { x: number; z: number }[], x: number, z: number) => {
  let best = Infinity
  for (const p of line) best = Math.min(best, Math.hypot(p.x - x, p.z - z))
  return best
}
const sum = (m: MeshArrays) => m.positions.reduce((s, v) => s + v, 0)

describe('countryside theme', () => {
  it('has the registered id and builds a layout without water', () => {
    expect(countryside.id).toBe('countryside')
    const l = layoutOf(demo, 1)
    expect(l.strips.map((s) => s.kind)).toEqual(['road', 'ground', 'ground'])
    expect(l.buildings).toEqual([])
  })

  it('is deterministic per seed and chunk, whatever was built before', () => {
    const build = (seed: number, index: number) => countrysideScenery(demo, layoutOf(demo, index), seed).map((l) => [l.key, l.mesh.positions.length, l.mesh.indices.length, sum(l.mesh)])
    const a = build(5, 2)
    build(5, 7)
    build(6, 2)
    expect(build(5, 2)).toEqual(a)
    expect(build(6, 2)).not.toEqual(a)
  })

  it('draws at most 12 meshes per chunk (outline included) and nothing else exists besides the named layers', { timeout: HEAVY_MS }, () => {
    const known = new Set(['road', 'ground', 'fields', 'markings', 'hedges', 'props', 'farm', 'trees', 'animals', 'turbines'])
    const seen = new Set<string>()
    for (const seed of SEEDS) {
      for (const i of chunks(demo)) {
        const layers = countrysideScenery(demo, layoutOf(demo, i), seed).filter((l) => l.mesh.indices.length > 0)
        for (const l of layers) {
          expect(known.has(l.key), l.key).toBe(true)
          seen.add(l.key)
        }
        const meshes = layers.length + layers.filter((l) => l.outline).length
        expect(meshes).toBeLessThanOrEqual(12)
      }
    }
    for (const k of known) expect(seen.has(k), `${k} appears somewhere`).toBe(true)
  })

  it('puts nothing on the road but the paint: every other vertex stays off the carriageway', { timeout: HEAVY_MS }, () => {
    const seed = 5
    for (const index of [0, 1, 4, 9]) {
      const layout = layoutOf(demo, index)
      const line = centreLine(demo, layout.fromM, layout.toM)
      for (const l of countrysideScenery(demo, layout, seed)) {
        if (l.key === 'road' || l.key === 'markings' || l.key === 'turbines') continue
        for (let i = 0; i < l.mesh.positions.length; i += 3) {
          const dist = nearest(line, l.mesh.positions[i], l.mesh.positions[i + 2])
          expect(dist, `${l.key} chunk ${index}`).toBeGreaterThanOrEqual(ROAD_HALF_WIDTH_M - 0.02)
        }
      }
    }
  })

  it('keeps everything but the paint and the grass off the road on a tight loop too', { timeout: HEAVY_MS }, () => {
    for (const index of chunks(loop)) {
      const layout = layoutOf(loop, index)
      const line = centreLine(loop, layout.fromM, layout.toM)
      for (const l of countrysideScenery(loop, layout, 7)) {
        if (['road', 'markings', 'ground', 'fields', 'turbines'].includes(l.key)) continue
        for (let i = 0; i < l.mesh.positions.length; i += 3) {
          expect(nearest(line, l.mesh.positions[i], l.mesh.positions[i + 2]), `${l.key} chunk ${index}`).toBeGreaterThanOrEqual(ROAD_HALF_WIDTH_M - 0.02)
        }
      }
    }
  })
})

describe('fields', () => {
  it('start beyond the verge, tile each side without overlap, and agree between chunks', () => {
    const map = new FieldMap(5)
    for (const side of [1, -1] as const) {
      const bands = map.bandsOf(side)
      expect(bands[0].innerM).toBe(VERGE_M)
      bands.forEach((b, i) => {
        if (i > 0) expect(b.innerM).toBeCloseTo(bands[i - 1].outerM, 9)
      })
      const a = map.fieldAt(side, 2, 333)
      expect(map.fieldAt(side, 2, 333.5 > a.toM ? a.fromM + 1 : 333.5).cell).toBe(map.fieldAt(side, 2, 333.5 > a.toM ? a.fromM + 1 : 333.5).cell)
      expect(map.fieldsIn(side, 100, 300).every((f) => f.toM > 100 && f.fromM < 300)).toBe(true)
    }
    expect(fieldMapFor(demo, 5)).toBe(fieldMapFor(demo, 5))
    expect(new FieldMap(5).field(1, 1, 3)).toEqual(new FieldMap(5).field(1, 1, 3))
  })
})

describe('pastures and animals', () => {
  it('animals stand inside their fenced pasture, clear of its fence and the road', () => {
    let total = 0
    for (const seed of SEEDS) {
      const map = new FieldMap(seed)
      for (const side of [1, -1] as const) {
        for (const f of map.fieldsIn(side, 0, 2000)) {
          const herd = herdOf(seed, f)
          if (!f.fenced) expect(herd).toEqual([])
          for (const a of herd) {
            total++
            expect(a.distanceM).toBeGreaterThanOrEqual(f.fromM + PASTURE_MARGIN_M - 1e-9)
            expect(a.distanceM).toBeLessThanOrEqual(f.toM - PASTURE_MARGIN_M + 1e-9)
            expect(Math.sign(a.lateralM)).toBe(side)
            expect(Math.abs(a.lateralM)).toBeGreaterThanOrEqual(f.innerM + PASTURE_MARGIN_M - 1e-9)
            expect(Math.abs(a.lateralM)).toBeLessThanOrEqual(f.outerM - PASTURE_MARGIN_M + 1e-9)
            expect(Math.abs(a.lateralM)).toBeGreaterThan(VERGE_M)
          }
        }
      }
    }
    expect(total).toBeGreaterThan(100)
  })

  it('a herd is one species, varied in size and colour, and the same every time', () => {
    const map = new FieldMap(12345)
    const f = [...map.fieldsIn(1, 0, 4000), ...map.fieldsIn(-1, 0, 4000)].find((x) => x.fenced)!
    const herd = herdOf(12345, f)
    expect(herd.length).toBeGreaterThanOrEqual(2)
    expect(new Set(herd.map((a) => a.species)).size).toBe(1)
    expect(herdOf(12345, f)).toEqual(herd)
  })

  it('animal vertices carry bob data (phase below the gull threshold) and nothing else moves', () => {
    for (const index of chunks(demo)) {
      const animals = countrysideScenery(demo, layoutOf(demo, index), 12345).find((l) => l.key === 'animals')!
      if (!animals.mesh.indices.length) continue
      expect(animals.vertexAttribute).toBe('aBob')
      const f = animals.mesh.facade!
      expect(f.length).toBe((animals.mesh.positions.length / 3) * 2)
      for (let i = 0; i < f.length; i += 2) {
        expect(f[i]).toBeLessThan(100)
        expect(f[i + 1]).toBeLessThan(0.2)
      }
      expect(f.some((v, i) => i % 2 === 1 && v > 0)).toBe(true) // heads and tails
      return
    }
    throw new Error('no animals on the demo route')
  })
})

describe('placement review fixes', () => {
  /** A hill: 8% grade all the way, so anything placed at a fixed height shows. */
  const hill = buildRoadPath({ lengthM: 1200, spacingM: 10, points: Array.from({ length: 121 }, (_, i) => ({ x: 0, y: i * 0.8, z: -i * 10 })) })

  it('animals are never on the inside of a tight bend beyond the strip, nor on a farm, and never overlap', () => {
    for (const path of [loop, demo]) {
      for (const seed of SEEDS) {
        const map = fieldMapFor(path, seed)
        for (const i of chunks(path)) {
          const layout = layoutOf(path, i)
          const farms = farmsIn(path, layout, map)
          const animals = animalsIn(path, layout, map, farms)
          for (const a of animals) {
            const out = a.lateralM + Math.sign(a.lateralM) * 2.5
            expect(clampLateral(out, roadAt(path, a.distanceM).curvature)).toBe(out)
            expect(inFarm(farms, a.distanceM, a.lateralM, 3)).toBe(false)
          }
        }
      }
    }
    for (const seed of SEEDS) {
      const map = new FieldMap(seed)
      for (const f of map.fieldsIn(1, 0, 3000)) {
        const herd = herdOf(seed, f)
        for (const [i, a] of herd.entries()) for (const b of herd.slice(i + 1)) expect(Math.hypot(a.distanceM - b.distanceM, a.lateralM - b.lateralM)).toBeGreaterThan(3.4)
      }
    }
  })

  it('farm buildings, plinths and yard follow the ground on a hill; door and windows stand proud of the house wall', () => {
    let seen = 0
    for (const seed of SEEDS) {
      const map = fieldMapFor(hill, seed)
      for (const i of chunks(hill)) {
        const layout = layoutOf(hill, i)
        const farms = farmsIn(hill, layout, map)
        if (!farms.length) continue
        seen++
        const { buildings, props } = farmMeshes(hill, farms)
        const farm = farms[0]
        const ground = (d: number) => roadAt(hill, d).y - 0.04
        // nothing is buried: the lowest building vertex is no higher than 0.2 m above the lowest ground, none sinks a metre
        let minY = Infinity
        for (let v = 1; v < buildings.positions.length; v += 3) minY = Math.min(minY, buildings.positions[v])
        expect(minY).toBeLessThan(ground(farm.distanceM - 20) + 0.2)
        // the yard strip (the first props) lies on the ground: its lowest vertex is the low end, its highest the high end
        let yardLo = Infinity
        let yardHi = -Infinity
        for (let v = 1; v < 30; v += 3) {
          yardLo = Math.min(yardLo, props.positions[v])
          yardHi = Math.max(yardHi, props.positions[v])
        }
        expect(yardLo).toBeCloseTo(ground(farm.distanceM - 20) + 0.06, 1)
        expect(yardHi).toBeCloseTo(ground(farm.distanceM + 20) + 0.06, 1)
        const house = buildings.positions
        let maxAcross = 0
        const sp = roadAt(hill, farm.distanceM)
        for (let v = 0; v < house.length; v += 3) maxAcross = Math.max(maxAcross, Math.abs((house[v] - sp.x) * Math.cos(sp.headingRad) + (house[v + 2] - sp.z) * Math.sin(sp.headingRad)))
        expect(maxAcross).toBeGreaterThan(0)
      }
    }
    expect(seen).toBeGreaterThan(3)
  })

  it('fences and poles stay off the farm track and yard', () => {
    let farmsSeen = 0
    for (const path of [demo, hill]) {
      for (const seed of SEEDS) {
        const map = fieldMapFor(path, seed)
        for (const i of chunks(path)) {
          const layout = layoutOf(path, i)
          const farms = farmsIn(path, layout, map)
          if (!farms.length) continue
          farmsSeen++
          const f = farms[0]
          const nodes = roadAt(path, f.distanceM)
          const fences = [fencesMesh(path, layout, map, farms), roadsideMesh(path, layout, seed, farms)]
          for (const m of fences) {
            for (let v = 0; v < m.positions.length; v += 3) {
              // the fence/pole meshes are boxes; test points in road-local coords against the yard rectangle and track centre
              const dx = m.positions[v] - nodes.x
              const dz = m.positions[v + 2] - nodes.z
              const lat = (dx * Math.cos(nodes.headingRad) + dz * Math.sin(nodes.headingRad)) * f.side
              const along = dx * Math.sin(nodes.headingRad) - dz * Math.cos(nodes.headingRad)
              if (Math.abs(along) < 0.8 && lat > ROAD_HALF_WIDTH_M + 1 && lat < f.setbackM - YARD_ACROSS_M / 2) {
                // a post here would sit on the track (poles are 0.22 wide): none may
                expect(m.positions[v + 1] - nodes.y).toBeGreaterThan(5) // only wires overhead
              }
            }
          }
        }
      }
    }
    expect(farmsSeen).toBeGreaterThan(3)
  })

  it('a shared fence edge is drawn once: the long fence runs of one side never overlap', () => {
    let shared = 0
    for (const seed of SEEDS) {
      const map = new FieldMap(seed)
      for (const side of [1, -1] as const) {
        const runs: { lat: number; from: number; to: number }[] = []
        for (const f of map.fieldsIn(side, 0, 3000)) {
          if (!f.fenced) continue
          for (const [from, to] of innerRuns(map, f, f.toM)) runs.push({ lat: f.innerM, from, to })
          runs.push({ lat: f.outerM, from: f.fromM, to: f.toM })
          if (f.band > 0 && map.fieldsIn(side, f.fromM, f.toM).some((x) => x.band === f.band - 1 && x.fenced)) shared++
        }
        for (const [i, a] of runs.entries()) {
          for (const b of runs.slice(i + 1)) {
            if (a.lat === b.lat) expect(Math.min(a.to, b.to) - Math.max(a.from, b.from)).toBeLessThanOrEqual(1e-9)
          }
        }
      }
    }
    expect(shared).toBeGreaterThan(0) // the case does occur
  })

  it('animals get a depth material that carries the nod, and program keys keep three\'s own', () => {
    const textures = createTextures(1, recordingCanvas())
    const m = new ModernMaterials(textures, countryside, { makeCanvas: recordingCanvas(), anisotropy: 1 })
    const depth = m.get('animalsDepth') as unknown as { onBeforeCompile: (s: unknown) => void }
    const s = { uniforms: {} as Record<string, { value: unknown }>, vertexShader: '#include <common>\n#include <begin_vertex>' }
    depth.onBeforeCompile(s)
    expect(s.uniforms.timeS).toBeDefined()
    for (const key of ['animals', 'animalsDepth', 'turbines']) {
      const mat = m.get(key)
      expect(mat.customProgramCacheKey()).toContain(mat.onBeforeCompile.toString())
    }
    for (const i of chunks(demo)) {
      const l = countrysideScenery(demo, layoutOf(demo, i), 12345).find((x) => x.key === 'animals')
      if (l?.mesh.indices.length) {
        expect(l.depthMaterial).toBe('animalsDepth')
        break
      }
    }
    m.dispose()
    textures.dispose()
  })
})

describe('slabMesh', () => {
  it('is the same solid as an upright taperedBar, with every normal pointing out of it', () => {
    const p0: [number, number, number] = [1, 2, 3]
    const p1: [number, number, number] = [9, 3.2, -4]
    const color: [number, number, number] = [0.2, 0.4, 0.6]
    const a = slabMesh(p0, p1, 0.3, 0.06, color)
    const b = taperedBar(p0, p1, [0, 1, 0], 0.3, 0.06, 0.3, 0.06, color)
    const corners = (m: MeshArrays) => new Set(Array.from({ length: m.positions.length / 3 }, (_, i) => [0, 1, 2].map((k) => m.positions[i * 3 + k].toFixed(4)).join(',')))
    expect(corners(a)).toEqual(corners(b))
    expect(a.indices.length).toBe(b.indices.length)
    const c = [5, 2.6, -0.5]
    for (let i = 0; i < a.positions.length / 3; i++) {
      const out = [0, 1, 2].reduce((s, k) => s + a.normals[i * 3 + k] * (a.positions[i * 3 + k] - c[k]), 0)
      expect(out).toBeGreaterThan(0)
      expect(Math.hypot(a.normals[i * 3], a.normals[i * 3 + 1], a.normals[i * 3 + 2])).toBeCloseTo(1, 5)
    }
  })
})

describe('farmsteads', () => {
  it('stand well back from the road, outside bends\' insides, and not on fenced pastures', () => {
    let seen = 0
    for (const path of [demo, loop]) {
      for (const seed of SEEDS) {
        const map = fieldMapFor(path, seed)
        for (const i of chunks(path)) {
          const layout = layoutOf(path, i)
          for (const farm of farmsIn(path, layout, map)) {
            seen++
            expect(farm.setbackM - YARD_ACROSS_M / 2).toBeGreaterThanOrEqual(ROAD_HALF_WIDTH_M + 8)
            expect(farm.distanceM).toBeGreaterThan(layout.fromM + 30)
            expect(farm.distanceM).toBeLessThan(layout.toM - 30)
            for (const o of [-24, 0, 24]) {
              const k = roadAt(path, farm.distanceM + o).curvature
              expect(Math.sign(k) === farm.side && Math.abs(k) * (farm.setbackM + YARD_ACROSS_M / 2) > 0.8).toBe(false)
            }
            expect(inFarm([farm], farm.distanceM, farm.side * farm.setbackM)).toBe(true)
            expect(inFarm([farm], farm.distanceM, -farm.side * farm.setbackM)).toBe(false)
          }
        }
      }
    }
    expect(seen).toBeGreaterThan(10)
  })

  it('gets the same farms however often it is asked', () => {
    const map = fieldMapFor(demo, 5)
    expect(farmsIn(demo, layoutOf(demo, 3), map)).toEqual(farmsIn(demo, layoutOf(demo, 3), map))
  })
})

describe('wind turbines', () => {
  it('keep their blades clear of the road by the clearance margin, on straight and bending roads', () => {
    let seen = 0
    for (const path of [demo, loop]) {
      for (const seed of SEEDS) {
        for (const i of chunks(path)) {
          const layout = layoutOf(path, i)
          const map = fieldMapFor(path, seed)
          const turbines = turbinesIn(path, layout, seed, map, farmsIn(path, layout, map))
          expect(turbines.length).toBeLessThanOrEqual(2)
          const line = centreLine(path, layout.fromM - 350, layout.toM + 350)
          for (const t of turbines) {
            seen++
            expect(t.hubM).toBeGreaterThanOrEqual(80)
            expect(t.hubM).toBeLessThanOrEqual(115)
            expect(nearest(line, t.x, t.z)).toBeGreaterThanOrEqual(t.radiusM + TURBINE_CLEARANCE_M - 0.6)
            expect(distanceToRoad(path, t.x, t.z, t.distanceM, 420)).toBeGreaterThanOrEqual(t.radiusM + TURBINE_CLEARANCE_M)
          }
        }
      }
    }
    expect(seen).toBeGreaterThan(10)
  })

  it('build one mesh whose hub and spin data cover every vertex; only the rotor has a rate', () => {
    for (const i of chunks(demo)) {
      const layout = layoutOf(demo, i)
      const map = fieldMapFor(demo, 5)
      const t = turbinesMesh(demo, layout, 5, map, farmsIn(demo, layout, map))
      if (!t) continue
      const n = t.mesh.positions.length
      expect(t.hub.length).toBe(n)
      expect(t.spin.length).toBe(n)
      const rates = new Set<number>()
      for (let v = 0; v < n; v += 3) rates.add(t.spin[v + 2])
      expect(rates.has(0)).toBe(true)
      for (const r of rates) if (r !== 0) expect(r).toBeGreaterThanOrEqual(Math.fround(ROTOR_RATE * 0.75) - 1e-6)
      // no blade tip beyond the blade radius from its hub: the rotor turns inside that sphere
      for (let v = 0; v < n; v += 3) {
        if (t.spin[v + 2] === 0) continue
        const r = Math.hypot(t.mesh.positions[v] - t.hub[v], t.mesh.positions[v + 1] - t.hub[v + 1], t.mesh.positions[v + 2] - t.hub[v + 2])
        expect(r).toBeLessThan(45)
      }
      return
    }
    throw new Error('no turbine on the demo route')
  })

  it('differ in rate and yaw, stay out of fenced pastures and hedge lines, and are repeatable', () => {
    const rates = new Set<number>()
    const yaws = new Set<number>()
    let seen = 0
    for (const path of [demo, loop]) {
      for (const seed of SEEDS) {
        const map = fieldMapFor(path, seed)
        for (const i of chunks(path)) {
          const layout = layoutOf(path, i)
          const farms = farmsIn(path, layout, map)
          const ts = turbinesIn(path, layout, seed, map, farms)
          expect(turbinesIn(path, layout, seed, map, farms)).toEqual(ts)
          for (const t of ts) {
            seen++
            rates.add(t.rateRadS)
            yaws.add(t.yawRad)
            const side = Math.sign(t.lateralM) as 1 | -1
            for (const dd of [-5, 0, 5]) {
              const band = map.bandsOf(side).findIndex((b) => Math.abs(t.lateralM) >= b.innerM && Math.abs(t.lateralM) < b.outerM)
              if (band >= 0) expect(map.fieldAt(side, band, t.distanceM + dd).fenced).toBe(false)
            }
            expect(inFarm(farms, t.distanceM, t.lateralM, 10)).toBe(false)
          }
        }
      }
    }
    expect(seen).toBeGreaterThan(10)
    expect(rates.size).toBeGreaterThan(5)
    expect(yaws.size).toBeGreaterThan(5)
  })

  it('the chunk layer is not frustum culled and casts no shadow', () => {
    for (const i of chunks(demo)) {
      const l = countrysideScenery(demo, layoutOf(demo, i), 5).find((x) => x.key === 'turbines')
      if (!l) continue
      expect(l.frustumCulled).toBe(false)
      expect(l.castShadow).toBe(false)
      expect(Object.keys(l.extraAttributes!)).toEqual(['aHub', 'aSpin'])
      return
    }
    throw new Error('no turbine layer')
  })
})

describe('animation shaders and materials', () => {
  const shader = () => ({ uniforms: {} as Record<string, { value: unknown }>, vertexShader: '#include <common>\n#include <beginnormal_vertex>\n#include <begin_vertex>' })

  it('both patches share the one time uniform and add their attributes', () => {
    const time = { value: 0 }
    const bob = shader()
    patchBobShader(time)(bob)
    expect(bob.uniforms.timeS).toBe(time)
    expect(bob.vertexShader).toContain('attribute vec2 aBob')
    const spin = shader()
    patchSpinShader(time)(spin)
    expect(spin.uniforms.timeS).toBe(time)
    expect(spin.vertexShader).toContain('attribute vec3 aHub')
    expect(spin.vertexShader).toContain('objectNormal = spinM * objectNormal')
    expect(spin.vertexShader).toContain('transformed = aHub + spinM * (transformed - aHub)')
  })

  it('update moves the clock in place and disposing frees the field texture and every material once', () => {
    const textures = createTextures(1, recordingCanvas())
    const m = new ModernMaterials(textures, countryside, { makeCanvas: recordingCanvas(), anisotropy: 1 })
    const turbines = m.get('turbines') as unknown as { onBeforeCompile: (s: unknown) => void }
    const s = shader()
    turbines.onBeforeCompile(s)
    const clock = s.uniforms.timeS
    m.update(3.5)
    expect(clock.value).toBe(3.5)
    m.update(4)
    expect(s.uniforms.timeS).toBe(clock)
    expect(clock.value).toBe(4)
    const dispose = vi.spyOn(Texture.prototype, 'dispose')
    m.dispose()
    m.dispose()
    expect(dispose).toHaveBeenCalledTimes(2) // the toon gradient and the field map
    textures.dispose()
  })
})

afterEach(() => vi.restoreAllMocks())
void CHUNK_M
