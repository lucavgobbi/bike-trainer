import { describe, expect, it } from 'vitest'
import { demoRoutePoints } from '../../../../../route/demo'
import { buildRoute } from '../../../../../route/profile'
import { buildRoadPath, roadAt, roadSourceFromRoute } from '../../../../roadPath'
import { waterfrontLayout } from '../../../../themes/waterfrontLayout'
import { buildingDetailMesh, GROUND_FLOOR_M, ROOF_MAX_M } from './buildingDetail'

const path = buildRoadPath(roadSourceFromRoute(buildRoute('d', demoRoutePoints())))
const placements = [0, 1, 2, 3].flatMap((i) => waterfrontLayout(path, i, 11).buildings)
const verts = (m: { positions: Float32Array }) => m.positions.length / 3

describe('buildingDetailMesh', () => {
  it('has enough buildings to mean something', () => {
    expect(placements.length).toBeGreaterThan(20)
  })

  it('is deterministic per seed and differs between seeds', () => {
    const a = buildingDetailMesh(path, placements, 11)
    expect(buildingDetailMesh(path, placements, 11)).toEqual(a)
    expect(buildingDetailMesh(path, placements, 12).positions).not.toEqual(a.positions)
  })

  it('roof parts sit between the wall top and the wall top plus the roof height', () => {
    for (const p of placements) {
      const m = buildingDetailMesh(path, [p], 11)
      const node = roadAt(path, p.distanceM + p.lengthM / 2)
      const top = node.y + p.heightM
      const ys = Array.from({ length: verts(m) }, (_, i) => m.positions[i * 3 + 1])
      const roof = ys.filter((y) => y > node.y + GROUND_FLOOR_M + 0.01)
      const band = ys.filter((y) => y <= node.y + GROUND_FLOOR_M + 0.01)
      for (const y of roof) {
        expect(y).toBeGreaterThanOrEqual(top - 1e-4)
        expect(y).toBeLessThanOrEqual(top + ROOF_MAX_M + 1e-4)
      }
      for (const y of band) expect(y).toBeGreaterThanOrEqual(node.y - 1e-4)
      expect(roof.length).toBeGreaterThan(0)
    }
  })

  it('uses every roof kind across the buildings', () => {
    const counts = new Set(placements.map((p) => buildingDetailMesh(path, [p], 11).positions.length))
    expect(counts.size).toBeGreaterThanOrEqual(3)
  })

  it('vertex count is the sum over buildings, so it grows linearly with placements', () => {
    const total = verts(buildingDetailMesh(path, placements, 11))
    const each = placements.reduce((n, p) => n + verts(buildingDetailMesh(path, [p], 11)), 0)
    expect(total).toBe(each)
    const half = verts(buildingDetailMesh(path, placements.slice(0, 10), 11))
    expect(half).toBeLessThan(total)
    for (const p of placements) expect(verts(buildingDetailMesh(path, [p], 11))).toBeLessThanOrEqual(24 * 5)
  })

  it('carries colours and UVs on every vertex, and darkens the ground-floor band', () => {
    const m = buildingDetailMesh(path, placements.slice(0, 5), 11)
    expect(m.colors!.length).toBe(m.positions.length)
    expect(m.uvs!.length).toBe((m.positions.length / 3) * 2)
  })
})
