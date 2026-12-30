import { describe, expect, it } from 'vitest'
import { demoRoutePoints } from '../../../../route/demo'
import { buildRoute } from '../../../../route/profile'
import { chunkCount } from '../../../chunks'
import { EMPTY_MESH, ROAD_HALF_WIDTH_M, type MeshArrays } from '../../../meshArrays'
import { buildRoadPath, roadSourceFromRoute, type RoadPath } from '../../../roadPath'
import { outAndBack, range } from '../../../testPaths.test-util'
import { waterfrontLayout } from '../../../themes/waterfrontLayout'
import { countrysideLayout } from './countryside/layout'
import { countrysideScenery } from './countryside/scenery'
import { GAP_SLOT_M as COUNTRY_SLOT_M } from './countryside/roadside'
import { fillGaps, NEAR_M, TALL_M } from './roadsideGaps'
import { GAP_SLOT_M as WATER_SLOT_M } from './waterfront/extras'
import { layoutToLayers } from './waterfront/scenery'

const demo = buildRoadPath(roadSourceFromRoute(buildRoute('d', demoRoutePoints()))) // straight north
const FLAT = new Set(['road', 'ground', 'promenade', 'water', 'fields', 'markings', 'boats', 'turbines'])
const SEEDS = [0, 1, 2, 3]
const themes = {
  waterfront: (p: RoadPath, i: number, seed: number) => layoutToLayers(p, waterfrontLayout(p, i, seed), seed),
  countryside: (p: RoadPath, i: number, seed: number) => countrysideScenery(p, countrysideLayout(p, i), seed),
}

/** Longest stretch of a side of the (straight, northbound) demo route with nothing tall near the road. */
function longestBareM(build: (typeof themes)['waterfront'], seed: number, side: 1 | -1): number {
  const at: number[] = [0, demo.lengthM]
  for (const i of range(chunkCount(demo.lengthM))) {
    for (const l of build(demo, i, seed)) {
      if (FLAT.has(l.key)) continue
      const p: MeshArrays['positions'] = l.mesh.positions
      for (let v = 0; v < p.length; v += 3) {
        const d = -p[v + 2]
        const lat = p[v] * side
        const node = demo.nodes[Math.min(demo.nodes.length - 1, Math.max(0, Math.round(d / demo.spacingM)))]
        if (lat > ROAD_HALF_WIDTH_M && lat < NEAR_M && p[v + 1] - node.y > TALL_M) at.push(d)
      }
    }
  }
  const sorted = at.toSorted((a, b) => a - b)
  return sorted.slice(1).reduce((best, d, k) => Math.max(best, d - sorted[k]), 0)
}

describe('bare roadsides', () => {
  it.each(Object.entries(themes))('%s: no side goes more than two slots without something tall', { timeout: 60_000 }, (name, build) => {
    const limit = 2 * (name === 'waterfront' ? WATER_SLOT_M : COUNTRY_SLOT_M)
    for (const seed of SEEDS) {
      for (const side of [1, -1] as const) expect(longestBareM(build, seed, side), `seed ${seed} side ${side}`).toBeLessThanOrEqual(limit)
    }
  })

  it('offers every slot of an empty chunk once per side, and only slots without a tall object otherwise', () => {
    const layout = countrysideLayout(demo, 1)
    const sites = fillGaps(demo, layout, 5, 25, [], (g) => g)
    expect(sites).toHaveLength((2 * (layout.toM - layout.fromM)) / 25)
    const n = demo.nodes[Math.round((layout.fromM + 5) / demo.spacingM)]
    const pole: MeshArrays = { ...EMPTY_MESH, positions: new Float32Array([n.x + 6, n.y + 5, n.z]) }
    const rest = fillGaps(demo, layout, 5, 25, [pole], (g) => g)
    expect(rest).toHaveLength(sites.length - 1)
  })

  it('tells how much room another part of the route leaves', () => {
    const path = buildRoadPath(outAndBack())
    const rooms = fillGaps(path, countrysideLayout(path, 0), 5, 25, [], (g) => ({ side: g.side, roomM: g.roomM }))
    for (const r of rooms) expect(r.roomM).toBeCloseTo(r.side === 1 ? 20 : NEAR_M, 0)
  })
})
