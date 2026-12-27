import { Texture } from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { demoRoutePoints } from '../../../../../route/demo'
import { buildRoute } from '../../../../../route/profile'
import { CHUNK_M, chunkCount } from '../../../../chunks'
import { clampLateral, ROAD_HALF_WIDTH_M, type MeshArrays } from '../../../../meshArrays'
import { buildRoadPath, roadAt, roadSourceFromRoute, type RoadPath } from '../../../../roadPath'
import { outAndBack } from '../../../../testPaths.test-util'
import { ModernMaterials } from '../../materials'
import { hexToLinearRgb } from '../../palette'
import { recordingCanvas } from '../../testing'
import { createTextures } from '../../textures'
import { countryside } from '.'
import { patchBobShader, patchSpinShader } from './animShader'
import { farmMeshes, farmsIn, inFarm, YARD_ACROSS_M, YARD_DY_M, type Farm } from './farm'
import { FieldMap, fieldMapFor, VERGE_M } from './fields'
import { FIELD_DY_M, groundAtWorld, slabMesh, spotAt, taperedBar } from './geometry'
import { countrysideLayout } from './layout'
import { COUNTRYSIDE_COLORS } from './palette'
import { animalsIn, fencesMesh, herdOf, innerRuns, PASTURE_MARGIN_M } from './pastures'
import { POLE_HEIGHT_M, POLE_LATERAL_M, POLE_SPACING_M, poleSide, roadsideMesh } from './roadside'
import { countrysideScenery } from './scenery'
import { BASE_CLEAR_M, distanceToRoad, ROTOR_RATE, TURBINE_CLEARANCE_M, turbinesIn, turbinesMesh } from './turbines'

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
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 12345, 987654]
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
      for (const [i, b] of bands.slice(1).entries()) expect(b.innerM).toBeCloseTo(bands[i].outerM, 9)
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
          expect(f.fenced ? [] : herd).toEqual([])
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

  /** A wide bend (radius 150 m, 0.9 turn) rising 8%: both a curve and a grade. */
  const climbingBend = (() => {
    const radius = 150
    const lengthM = 2 * Math.PI * radius * 0.9
    const n = Math.ceil(lengthM / 10)
    const points = Array.from({ length: n + 1 }, (_, i) => {
      const a = (i / n) * Math.PI * 2 * 0.9
      return { x: Math.sin(a) * radius, y: (i * lengthM * 0.08) / n, z: -Math.cos(a) * radius + radius }
    })
    return buildRoadPath({ lengthM, spacingM: lengthM / n, points })
  })()

  const near = (a: number[], b: number[]) => a.every((v, i) => Math.abs(v - b[i]) < 1e-4)
  /** Positions of the vertices of a mesh that carry this (linear) colour. */
  const withColour = (m: MeshArrays, hex: number): [number, number, number][] => {
    const rgb = hexToLinearRgb(hex)
    const out: [number, number, number][] = []
    for (let v = 0; v < m.positions.length; v += 3) if (near([m.colors![v], m.colors![v + 1], m.colors![v + 2]], rgb)) out.push([m.positions[v], m.positions[v + 1], m.positions[v + 2]])
    return out
  }

  /** The house stands on the ground at every corner (never buried, never floating without a plinth), the windows and door are proud of its road wall, the yard lies on the ground. */
  function checkFarmOnGround(path: RoadPath, farm: Farm, { buildings, props }: { buildings: MeshArrays; props: MeshArrays }): void {
    const d0 = farm.distanceM
    const ground = (p: number[]) => groundAtWorld(path, p[0], p[2], d0)
    const house = withColour(buildings, COUNTRYSIDE_COLORS.house)
    expect(house.length).toBe(24)
    const floor = Math.min(...house.map((p) => p[1]))
    const plinth = withColour(buildings, COUNTRYSIDE_COLORS.siloDome)
    const corners = house.filter((p) => Math.abs(p[1] - floor) < 1e-4).map((corner) => ({ corner, g: ground(corner) }))
    for (const { g } of corners) expect(floor, 'not buried').toBeGreaterThanOrEqual(g - 0.01)
    // floating on this side: a plinth must reach down to the ground under this corner
    for (const { corner, g } of corners.filter((c) => floor - c.g > 0.03)) {
      const under = plinth.filter((p) => Math.hypot(p[0] - corner[0], p[2] - corner[2]) < 1.2 && Math.abs(p[1] - floor) > 1e-4)
      expect(under.length, 'plinth under a floating corner').toBeGreaterThan(0)
      expect(Math.min(...under.map((p) => p[1])), 'plinth reaches the ground').toBeLessThanOrEqual(g + 0.05)
    }
    // across the yard, away from the road: the road-facing wall is the house's lowest u
    const node = roadAt(path, d0)
    const u = (p: number[]) => ((p[0] - node.x) * Math.cos(node.headingRad) + (p[2] - node.z) * Math.sin(node.headingRad)) * farm.side
    const wallU = Math.min(...house.map(u))
    const windows = withColour(buildings, 0x35506a)
    expect(windows.length).toBe(48)
    const proud = (ps: number[][]) => {
      expect(Math.min(...ps.map(u))).toBeLessThanOrEqual(wallU - 0.03)
      expect(Math.min(...ps.map(u))).toBeGreaterThanOrEqual(wallU - 0.15)
      expect(Math.max(...ps.map(u))).toBeGreaterThan(wallU) // set into the wall, not floating off it
    }
    proud(windows)
    proud(withColour(buildings, COUNTRYSIDE_COLORS.barn).filter((p) => u(p) < wallU + 0.2)) // the door
    // yard and track: every gravel vertex is the ground plus the yard's own offset
    const gravel = withColour(props, COUNTRYSIDE_COLORS.gravel)
    expect(gravel.length).toBeGreaterThan(0)
    for (const p of gravel) expect(p[1] - ground(p)).toBeCloseTo(YARD_DY_M - FIELD_DY_M, 2)
  }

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
            expect(clampLateral(out, roadAt(path, a.distanceM))).toBe(out)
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
        checkFarmOnGround(hill, farms[0], farmMeshes(hill, farms))
      }
    }
    expect(seen).toBeGreaterThan(3)
  })

  it('the same holds on a bend that climbs: buildings read the ground where they stand, not on the tangent', () => {
    let seen = 0
    for (const seed of SEEDS) {
      const map = fieldMapFor(climbingBend, seed)
      for (const i of chunks(climbingBend)) {
        const farms = farmsIn(climbingBend, layoutOf(climbingBend, i), map)
        if (!farms.length) continue
        seen++
        checkFarmOnGround(climbingBend, farms[0], farmMeshes(climbingBend, farms))
      }
    }
    expect(seen).toBeGreaterThan(3)
  })

  it('groundAtWorld finds the section a point lies on, also deep inside a 60 m bend (a yard on the inside)', () => {
    const radius = 60
    const lengthM = 2 * Math.PI * radius * 0.8
    const n = Math.ceil(lengthM / 10)
    // steep (30%), so a section found a few centimetres off along the road would show in the height
    const steep = buildRoadPath({
      lengthM, spacingM: lengthM / n,
      points: Array.from({ length: n + 1 }, (_, i) => {
        const a = (i / n) * Math.PI * 2 * 0.8
        return { x: Math.sin(a) * radius, y: (i * lengthM * 0.3) / n, z: -Math.cos(a) * radius + radius }
      }),
    })
    let checked = 0
    for (let d = 30; d < steep.lengthM - 30; d += 7) {
      const node = roadAt(steep, d)
      for (const lat of [-40, -20, 20, 40]) {
        if (clampLateral(lat, node) !== lat) continue // beyond the strip's reach: no ground there
        const x = node.x + Math.cos(node.headingRad) * lat
        const z = node.z + Math.sin(node.headingRad) * lat
        for (const guess of [-20, 0, 20]) {
          const y = groundAtWorld(steep, x, z, Math.min(steep.lengthM, Math.max(0, d + guess)))
          expect(Math.abs(y - (node.y + FIELD_DY_M)), `d ${d}, lateral ${lat}, guess ${guess}`).toBeLessThan(0.01)
          checked++
        }
      }
    }
    expect(checked).toBeGreaterThan(100)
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
                // oxlint-disable-next-line vitest/no-conditional-expect -- the guard picks the vertices on the track; asserting only those is the test
                expect(m.positions[v + 1] - nodes.y).toBeGreaterThan(5) // only wires overhead
              }
            }
          }
        }
      }
    }
    expect(farmsSeen).toBeGreaterThan(3)
  })

  it('every wire ends at a pole that is drawn (a skipped pole takes its spans with it)', { timeout: HEAVY_MS }, () => {
    let ends = 0
    let skipped = 0
    for (const path of [demo, loop, climbingBend]) {
      for (const seed of SEEDS) {
        const props = chunks(path).map((i) => countrysideScenery(path, layoutOf(path, i), seed).find((l) => l.key === 'props')!.mesh)
        const wires = props.flatMap((m) => withColour(m, COUNTRYSIDE_COLORS.wire))
        const posts = props.flatMap((m) => withColour(m, COUNTRYSIDE_COLORS.post))
        const lateral = poleSide(seed) * POLE_LATERAL_M
        for (let k = 0; k * POLE_SPACING_M <= path.lengthM; k++) {
          const spots = [-0.7, 0, 0.7].map((off) => spotAt(path, k * POLE_SPACING_M, lateral + off))
          const top = spots[1].y + POLE_HEIGHT_M - 0.15
          const horizontal = (p: number[], s: { x: number; z: number }) => Math.hypot(p[0] - s.x, p[2] - s.z)
          const wireEnds = wires.filter((p) => spots.some((s) => horizontal(p, s) < 0.2) && Math.abs(p[1] - top) < 0.15)
          const poleTops = posts.filter((p) => horizontal(p, spots[1]) < 1.2 && p[1] > spots[1].y + POLE_HEIGHT_M - 0.5)
          if (wireEnds.length > 0) {
            ends++
            // oxlint-disable-next-line vitest/no-conditional-expect -- only poles that carry wires are checked; the else branch counts skipped ones
            expect(poleTops.length, `pole ${k} carries wires, so it must be drawn (seed ${seed})`).toBeGreaterThan(0)
          } else if (poleTops.length === 0) skipped++
        }
      }
    }
    expect(ends).toBeGreaterThan(50)
    expect(skipped).toBeGreaterThan(0) // the case occurs: farms and bends do skip poles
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
          for (const b of runs.slice(i + 1).filter((x) => x.lat === a.lat)) {
            expect(Math.min(a.to, b.to) - Math.max(a.from, b.from)).toBeLessThanOrEqual(1e-9)
          }
        }
      }
    }
    expect(shared).toBeGreaterThan(0) // the case does occur
  })

  it('the fence mesh has no duplicated post or rail (corners and run joints included)', { timeout: HEAVY_MS }, () => {
    let boxes = 0
    for (const path of [demo, loop]) {
      for (const seed of SEEDS) {
        const map = fieldMapFor(path, seed)
        for (const i of chunks(path)) {
          const m = fencesMesh(path, layoutOf(path, i), map, [])
          expect(m.positions.length % 72).toBe(0) // posts and rails are 24-vertex boxes
          const centres: number[][] = []
          for (let v = 0; v < m.positions.length; v += 72) {
            centres.push([0, 1, 2].map((k) => {
              let axisSum = 0
              for (let j = 0; j < 24; j++) axisSum += m.positions[v + j * 3 + k]
              return axisSum / 24
            }))
          }
          // a 2 cm grid: two centres closer than 1 cm are in the same or a neighbouring cell
          const grid = new Map<string, number[][]>()
          let close = 0
          for (const a of centres) {
            const [gx, gy, gz] = a.map((v) => Math.floor(v / 0.02))
            for (let x = -1; x <= 1; x++) {
              for (let y = -1; y <= 1; y++) {
                for (let z = -1; z <= 1; z++) {
                  for (const b of grid.get(`${gx + x},${gy + y},${gz + z}`) ?? []) if (Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 0.01) close++
                }
              }
            }
            const key = `${gx},${gy},${gz}`
            grid.set(key, [...(grid.get(key) ?? []), a])
          }
          expect(close, `duplicated boxes in chunk ${i}, seed ${seed}`).toBe(0)
          boxes += centres.length
        }
      }
    }
    expect(boxes).toBeGreaterThan(500)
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
    let withAnimals: ReturnType<typeof countrysideScenery>[number] | undefined
    for (const i of chunks(demo)) {
      const l = countrysideScenery(demo, layoutOf(demo, i), 12345).find((x) => x.key === 'animals')
      if (l?.mesh.indices.length) {
        withAnimals = l
        break
      }
    }
    expect(withAnimals?.depthMaterial ?? 'animalsDepth').toBe('animalsDepth')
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

  it('are not placed across another part of the route', () => {
    const path = buildRoadPath(outAndBack())
    let away = 0
    for (const seed of SEEDS) {
      const map = fieldMapFor(path, seed)
      for (const i of chunks(path)) {
        for (const farm of farmsIn(path, layoutOf(path, i), map)) {
          expect(farm.side).toBe(-1)
          away++
        }
      }
    }
    expect(away).toBeGreaterThan(0)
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
      for (const r of [...rates].filter((x) => x !== 0)) expect(r).toBeGreaterThanOrEqual(Math.fround(ROTOR_RATE * 0.75) - 1e-6)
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
            const band = map.bandsOf(side).findIndex((b) => Math.abs(t.lateralM) >= b.innerM && Math.abs(t.lateralM) < b.outerM)
            for (const dd of band >= 0 ? [-5, 0, 5] : []) expect(map.fieldAt(side, band, t.distanceM + dd).fenced).toBe(false)
            expect(inFarm(farms, t.distanceM, t.lateralM, 10)).toBe(false)
            // clear of every hedge line: the band edges along the road, and the cell starts across the band it stands in
            const l = Math.abs(t.lateralM)
            for (const b of map.bandsOf(side)) {
              expect(Math.abs(l - b.innerM)).toBeGreaterThanOrEqual(BASE_CLEAR_M)
              expect(Math.abs(l - b.outerM)).toBeGreaterThanOrEqual(BASE_CLEAR_M)
            }
            for (const b of map.bandsOf(side).filter((x) => l >= x.innerM && l < x.outerM)) {
              const into = (((t.distanceM - b.offsetM) % b.cellM) + b.cellM) % b.cellM
              expect(Math.min(into, b.cellM - into)).toBeGreaterThanOrEqual(BASE_CLEAR_M)
            }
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
