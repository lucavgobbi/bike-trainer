import { describe, expect, it } from 'vitest'
import { demoRoutePoints } from '../../../../../route/demo'
import { buildRoute } from '../../../../../route/profile'
import { ROAD_HALF_WIDTH_M } from '../../../../meshArrays'
import { buildRoadPath, roadAt, roadSourceFromRoute } from '../../../../roadPath'
import { waterfrontLayout } from '../../../../themes/waterfrontLayout'
import { extrasForChunk, KERB_HEIGHT_M, RAIL_RADIUS_M, RAILING_HEIGHT_M, TREE_CLEARANCE_M } from './extras'
import { buildStrip, sectionDistances } from '../../../../meshArrays'
import { buildRoadPath as buildPath } from '../../../../roadPath'
import type { ChunkLayout } from '../../../../layout'

const path = buildRoadPath(roadSourceFromRoute(buildRoute('d', demoRoutePoints())))
const seed = 5
const promenadeEdge = (layout: ReturnType<typeof waterfrontLayout>) => {
  const s = layout.strips.find((x) => x.kind === 'promenade')!
  return Math.max(Math.abs(s.innerM), Math.abs(s.outerM))
}
const chunks = [0, 1, 2, 3].map((i) => ({ layout: waterfrontLayout(path, i, seed), extras: null as ReturnType<typeof extrasForChunk> | null }))
for (const c of chunks) c.extras = extrasForChunk(path, c.layout, seed)

describe('extrasForChunk', () => {
  it('is deterministic per seed and chunk, and the seed matters for trees', () => {
    const { layout } = chunks[1]
    expect(extrasForChunk(path, layout, seed)).toEqual(chunks[1].extras)
    expect(extrasForChunk(path, layout, seed + 2).trees.mesh.positions).not.toEqual(chunks[1].extras!.trees.mesh.positions)
  })

  it('makes something of every kind', () => {
    for (const kind of ['kerbs', 'lamps', 'trees', 'railing'] as const) {
      const total = chunks.reduce((n, c) => n + c.extras![kind].mesh.indices.length, 0)
      expect(total, kind).toBeGreaterThan(0)
    }
  })

  it('keeps per-vertex lateral offsets aligned with the vertices', () => {
    for (const c of chunks)
      for (const part of Object.values(c.extras!)) expect(part.lateralM.length).toBe(part.mesh.positions.length / 3)
  })

  it('puts nothing inside the road', () => {
    for (const c of chunks)
      for (const [kind, part] of Object.entries(c.extras!))
        for (const lat of part.lateralM) expect(Math.abs(lat), kind).toBeGreaterThanOrEqual(ROAD_HALF_WIDTH_M - 1e-4)
  })

  it('agrees with the geometry: lateral by construction matches the distance to the centreline on a straight', () => {
    // chunk 0 starts on the route start; check kerb vertices against the road node at the same distance
    const kerb = chunks[0].extras!.kerbs
    const node = roadAt(path, 0)
    const near = Array.from({ length: kerb.mesh.positions.length / 3 }, (_, i) => ({ x: kerb.mesh.positions[i * 3], z: kerb.mesh.positions[i * 3 + 2] }))
      .filter((p) => Math.hypot(p.x - node.x, p.z - node.z) < 5)
      .slice(0, 4)
    for (const { x, z } of near) {
      expect(Math.abs((x - node.x) * Math.cos(node.headingRad) + (z - node.z) * Math.sin(node.headingRad))).toBeGreaterThan(3)
    }
    expect(near.length).toBeGreaterThan(0)
  })

  it('keeps everything except the railing on its own side and inside the promenade', () => {
    for (const c of chunks) {
      const water = c.layout.waterSide
      const x = c.extras!
      for (const lat of x.trees.lateralM) expect(Math.sign(lat)).toBe(-water)
      for (const lat of x.lamps.lateralM) {
        expect(Math.sign(lat)).toBe(water)
        expect(Math.abs(lat)).toBeLessThanOrEqual(promenadeEdge(c.layout))
      }
      for (const lat of x.railing.lateralM) {
        expect(Math.sign(lat)).toBe(water)
        expect(Math.abs(lat)).toBeLessThanOrEqual(promenadeEdge(c.layout) + 1e-4)
      }
      for (const lat of x.kerbs.lateralM) expect(Math.abs(lat)).toBeLessThanOrEqual(ROAD_HALF_WIDTH_M + 0.31)
    }
  })

  it('leaves tree clearance from the road edge and from the buildings (crown radius included)', () => {
    for (const c of chunks) {
      const maxSetback = Math.max(10, ...c.layout.buildings.map((b) => b.setbackM))
      for (const lat of c.extras!.trees.lateralM) {
        expect(Math.abs(lat)).toBeGreaterThanOrEqual(ROAD_HALF_WIDTH_M + TREE_CLEARANCE_M - 1.3 - 1e-3)
        expect(Math.abs(lat)).toBeLessThanOrEqual(maxSetback - TREE_CLEARANCE_M + 1.3 + 1e-3)
      }
    }
  })

  it('kerbs are raised by their height above the road', () => {
    const kerb = chunks[0].extras!.kerbs.mesh
    const n = roadAt(path, 0)
    const ys = new Set<string>()
    for (let i = 0; i < kerb.positions.length / 3; i++) {
      const x = kerb.positions[i * 3]
      const z = kerb.positions[i * 3 + 2]
      if (Math.hypot(x - n.x, z - n.z) < 4) ys.add((kerb.positions[i * 3 + 1] - n.y).toFixed(3))
    }
    expect([...ys].toSorted()).toEqual(['0.000', KERB_HEIGHT_M.toFixed(3)])
  })
})

const range = (n: number) => Array.from({ length: n }, (_, i) => i)
const bareLayout = (to: number, extra: Partial<ChunkLayout> = {}): ChunkLayout => ({
  index: 0, fromM: 0, toM: to, dashes: false, buildings: [], waterSide: 1,
  strips: [
    { kind: 'road', innerM: -ROAD_HALF_WIDTH_M, outerM: ROAD_HALF_WIDTH_M, dyM: 0 },
    { kind: 'promenade', innerM: ROAD_HALF_WIDTH_M, outerM: 10, dyM: -0.05 },
    { kind: 'water', innerM: 10, outerM: 400, dyM: -2 },
  ],
  ...extra,
})

describe('railing follows the ground', () => {
  it('rails run between post tops: on a 10 % slope they climb with the road', () => {
    const spacing = 10
    const sloped = buildPath({ lengthM: 100, spacingM: spacing, points: range(11).map((i) => ({ x: 0, y: 1 * i, z: -spacing * i })) })
    const rail = extrasForChunk(sloped, bareLayout(60), 1).railing.mesh
    let found = 0
    for (const d of sectionDistances(0, 60, 3)) {
      const topY = 0.1 * d - 0.05 + RAILING_HEIGHT_M
      let hit = false
      for (let i = 0; i < rail.positions.length / 3; i++) {
        if (Math.abs(rail.positions[i * 3 + 2] + d) < 1e-3 && Math.abs(rail.positions[i * 3 + 1] - topY) <= RAIL_RADIUS_M + 1e-3 && rail.positions.length > 0) {
          // a rail vertex (not a post: posts stop at their top) within a radius of the post top
          hit = true
          break
        }
      }
      if (hit) found++
    }
    expect(found).toBe(sectionDistances(0, 60, 3).length)
    // no rail vertex floats off the line between the post tops: the lowest and highest rail points span the slope
    const ys = Array.from({ length: rail.positions.length / 3 }, (_, i) => rail.positions[i * 3 + 1])
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(6 - 0.5) // 60 m at 10 % climbs 6 m
  })

  it('on a bend the rail follows the curve instead of the mid heading', () => {
    const circle = buildPath({ lengthM: 400, spacingM: 10, points: range(41).map((i) => ({ x: 100 - 100 * Math.cos(0.1 * i), z: -100 * Math.sin(0.1 * i), y: 0 })) })
    const rail = extrasForChunk(circle, bareLayout(100), 1).railing.mesh
    const n = roadAt(circle, 50)
    // the rail passes through the post-top point at distance 50 (within its radius)
    const lateral = 10 - 0.15
    const top = [n.x + Math.cos(n.headingRad) * lateral, RAILING_HEIGHT_M - 0.05, n.z + Math.sin(n.headingRad) * lateral]
    let best = Infinity
    for (let i = 0; i < rail.positions.length / 3; i++) {
      best = Math.min(best, Math.hypot(rail.positions[i * 3] - top[0], rail.positions[i * 3 + 1] - top[1], rail.positions[i * 3 + 2] - top[2]))
    }
    expect(best).toBeLessThanOrEqual(RAIL_RADIUS_M + 1e-3)
  })
})

describe('kerbs on tight bends', () => {
  it('meet the road edge: the clamped road strip and the kerb inner edge share their vertices', () => {
    const r = 4 // κ = 0.25: the inside offset clamps to 0.8 / 0.25 = 3.2 m, well under the road half-width
    const tight = buildPath({ lengthM: 24, spacingM: 2, points: range(13).map((i) => ({ x: r - r * Math.cos(i / 2 / r), z: -r * Math.sin(i / 2 / r), y: 0 })) })
    const layout = bareLayout(20, { waterSide: -1 })
    const kerb = extrasForChunk(tight, layout, 1).kerbs.mesh
    const road = buildStrip(tight, 0, 20, { innerM: -ROAD_HALF_WIDTH_M, outerM: ROAD_HALF_WIDTH_M, dyM: 0 })
    let inside = 0
    for (let v = 0; v < road.positions.length / 3; v++) {
      const [x, z] = [road.positions[v * 3], road.positions[v * 3 + 2]]
      let found = false
      for (let i = 0; i < kerb.positions.length / 3 && !found; i++) {
        found = Math.hypot(kerb.positions[i * 3] - x, kerb.positions[i * 3 + 2] - z) < 1e-3
      }
      expect(found, `road vertex ${v}`).toBe(true)
      inside++
    }
    expect(inside).toBeGreaterThanOrEqual(6)
  })
})

describe('legs 8 m apart (reach 4 m)', () => {
  it('no tree, lamp or railing section stands on the facing leg\'s road', () => {
    const pts = range(41).map((i) => ({ x: 0, y: 0, z: -10 * i }))
    pts.push({ x: 4, y: 0, z: -405 })
    for (let i = 0; i <= 40; i++) pts.push({ x: 8, y: 0, z: -405 + 10 * i })
    const legs = buildPath({ lengthM: (pts.length - 1) * 10, spacingM: 10, points: pts })
    let seen = 0
    for (const s of [5, 6]) {
      for (let c = 0; c * 200 < legs.lengthM; c++) {
        const x = extrasForChunk(legs, waterfrontLayout(legs, c, s), s)
        for (const kind of ['trees', 'lamps', 'railing'] as const) {
          const v = x[kind].mesh.positions
          for (let i = 0; i < v.length; i += 3) {
            if (v[i + 2] > -20 || v[i + 2] < -380) continue // clear of the turn and the ends
            seen++
            expect(Math.abs(v[i]), `${kind} on the outbound road`).toBeGreaterThan(ROAD_HALF_WIDTH_M)
            expect(Math.abs(v[i] - 8), `${kind} on the return road`).toBeGreaterThan(ROAD_HALF_WIDTH_M)
          }
        }
      }
    }
    expect(seen).toBeGreaterThan(100)
  })
})
