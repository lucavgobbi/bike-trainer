import { describe, expect, it } from 'vitest'
import { demoRoutePoints } from '../../../route/demo'
import { buildRoute } from '../../../route/profile'
import { ROAD_HALF_WIDTH_M } from '../../meshArrays'
import { buildRoadPath, roadAt, roadSourceFromRoute } from '../../roadPath'
import { waterfront } from '../../waterfront'
import { extrasForChunk, KERB_HEIGHT_M, TREE_CLEARANCE_M } from './extras'

const path = buildRoadPath(roadSourceFromRoute(buildRoute('d', demoRoutePoints())))
const seed = 5
const promenadeEdge = (layout: ReturnType<typeof waterfront.buildLayout>) => {
  const s = layout.strips.find((x) => x.kind === 'promenade')!
  return Math.max(Math.abs(s.innerM), Math.abs(s.outerM))
}
const chunks = [0, 1, 2, 3].map((i) => ({ layout: waterfront.buildLayout(path, i, seed), extras: null as ReturnType<typeof extrasForChunk> | null }))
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
    let checked = 0
    for (let i = 0; i < kerb.mesh.positions.length / 3 && checked < 4; i++) {
      const x = kerb.mesh.positions[i * 3]
      const z = kerb.mesh.positions[i * 3 + 2]
      if (Math.hypot(x - node.x, z - node.z) < 5) {
        expect(Math.abs((x - node.x) * Math.cos(node.headingRad) + (z - node.z) * Math.sin(node.headingRad))).toBeGreaterThan(3)
        checked++
      }
    }
    expect(checked).toBeGreaterThan(0)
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
    expect([...ys].sort()).toEqual(['0.000', KERB_HEIGHT_M.toFixed(3)])
  })
})
