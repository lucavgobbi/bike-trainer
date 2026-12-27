import { describe, expect, it } from 'vitest'
import {
  boxMesh, buildDashes, buildStrip, clampLateral, mergeMeshes, sectionDistances, type MeshArrays,
} from './meshArrays'
import { buildRoadPath, roadAt, type RoadPath } from './roadPath'
import { outAndBack } from './testPaths.test-util'

const range = (n: number) => Array.from({ length: n }, (_, i) => i)

function straightPath(lengthM: number, slopePct = 0): RoadPath {
  const n = Math.ceil(lengthM / 10)
  const spacing = lengthM / n
  return buildRoadPath({
    lengthM,
    spacingM: spacing,
    points: range(n + 1).map((i) => ({ x: 0, y: (slopePct / 100) * spacing * i, z: -spacing * i })),
  })
}

const circlePoints = range(41).map((i) => ({ x: 100 - 100 * Math.cos(0.1 * i), z: -100 * Math.sin(0.1 * i), y: 0 }))
const circlePath = buildRoadPath({ lengthM: 400, spacingM: 10, points: circlePoints })
const mirrorPath = buildRoadPath({ lengthM: 400, spacingM: 10, points: circlePoints.map((p) => ({ x: -p.x, y: p.y, z: p.z })) })

function triNormals(m: MeshArrays): [number, number, number][] {
  const p = m.positions
  const out: [number, number, number][] = []
  for (let t = 0; t < m.indices.length; t += 3) {
    const [i0, i1, i2] = [m.indices[t] * 3, m.indices[t + 1] * 3, m.indices[t + 2] * 3]
    const a = [p[i1] - p[i0], p[i1 + 1] - p[i0 + 1], p[i1 + 2] - p[i0 + 2]]
    const b = [p[i2] - p[i0], p[i2 + 1] - p[i0 + 1], p[i2 + 2] - p[i0 + 2]]
    out.push([a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]])
  }
  return out
}

const vertex = (m: MeshArrays, i: number) => [m.positions[i * 3], m.positions[i * 3 + 1], m.positions[i * 3 + 2]]

describe('UVs', () => {
  it('are only present when asked', () => {
    const path = straightPath(100)
    expect(buildStrip(path, 0, 50, { innerM: -3, outerM: 3, dyM: 0 }).uvs).toBeUndefined()
    const box = { cx: 0, cy: 0, cz: 0, sizeAlong: 4, sizeUp: 6, sizeAcross: 2, headingRad: 0, color: [1, 1, 1] as [number, number, number] }
    expect(boxMesh(box).uvs).toBeUndefined()
    expect(mergeMeshes([boxMesh(box), boxMesh(box)]).uvs).toBeUndefined()
  })

  it('strip u rises 0.1 per metre and v follows the lateral offset', () => {
    const path = straightPath(100)
    const m = buildStrip(path, 0, 50, { innerM: -3, outerM: 5, dyM: 0, uvs: true })
    const uvs = m.uvs!
    expect(uvs.length).toBe((m.positions.length / 3) * 2)
    const last = m.positions.length / 3 - 1
    expect(uvs[0]).toBeCloseTo(0)
    expect(uvs[last * 2]).toBeCloseTo(5, 5)
    expect(uvs[1]).toBeCloseTo(-0.3, 5)
    expect(uvs[3]).toBeCloseTo(0.5, 5)
    for (let i = 2; i < last; i += 2) expect(uvs[i * 2]).toBeGreaterThan(uvs[(i - 2) * 2])
  })

  it('box u and v are metres along the face width and up the face', () => {
    const m = boxMesh({ cx: 0, cy: 0, cz: 0, sizeAlong: 4, sizeUp: 6, sizeAcross: 2, headingRad: 0, color: [1, 1, 1], uvs: true })
    const uvs = m.uvs!
    expect(uvs.length).toBe(48)
    // every face spans (width x height) or (along x across): extents in metres are one of these pairs
    const pairs = new Set<string>()
    for (let f = 0; f < 6; f++) {
      const us = [0, 1, 2, 3].map((i) => uvs[(f * 4 + i) * 2])
      const vs = [0, 1, 2, 3].map((i) => uvs[(f * 4 + i) * 2 + 1])
      pairs.add(`${Math.max(...us) - Math.min(...us)}x${Math.max(...vs) - Math.min(...vs)}`)
    }
    // side faces: width x 6 (up); top/bottom: across x along
    expect([...pairs].toSorted()).toEqual(['2x4', '2x6', '4x6'])
  })

  it.each([0, 0.7, -2.2])('side faces are upright: v rises with world height on every side (heading %f)', (headingRad) => {
    const m = boxMesh({ cx: 3, cy: 10, cz: -4, sizeAlong: 4, sizeUp: 6, sizeAcross: 2, headingRad, color: [1, 1, 1], uvs: true })
    let sideVerts = 0
    for (let i = 0; i < 24; i++) {
      if (Math.abs(m.normals[i * 3 + 1]) > 0.5) continue // top and bottom
      sideVerts++
      expect(m.uvs![i * 2 + 1] - (m.positions[i * 3 + 1] - 7)).toBeCloseTo(0, 5) // v = height above the base (y = 7)
    }
    expect(sideVerts).toBe(16)
  })

  it('uvOriginY puts v = 0 at street level, so the window grid keeps its phase', () => {
    const o = { cx: 0, cy: 10, cz: 0, sizeAlong: 4, sizeUp: 6, sizeAcross: 2, headingRad: 0.3, color: [1, 1, 1] as [number, number, number], uvs: true }
    const base = boxMesh(o)
    const street = boxMesh({ ...o, uvOriginY: 9.5 })
    for (let i = 0; i < 24; i++) {
      if (Math.abs(base.normals[i * 3 + 1]) > 0.5) continue
      expect(street.uvs![i * 2 + 1] - base.uvs![i * 2 + 1]).toBeCloseTo(7 - 9.5, 5)
      expect(street.uvs![i * 2 + 1]).toBeCloseTo(street.positions[i * 3 + 1] - 9.5, 5)
    }
  })

  it('merging keeps UVs aligned and rejects mixed parts', () => {
    const o = { cx: 0, cy: 0, cz: 0, sizeAlong: 1, sizeUp: 1, sizeAcross: 1, headingRad: 0, color: [1, 1, 1] as [number, number, number] }
    const a = boxMesh({ ...o, uvs: true })
    const merged = mergeMeshes([a, a])
    expect(merged.uvs!.length).toBe(96)
    expect(() => mergeMeshes([a, boxMesh(o)])).toThrow(/UVs/)
  })
})

describe('sectionDistances / clampLateral', () => {
  it('splits a range', () => {
    const d = sectionDistances(0, 200)
    expect(d).toHaveLength(21)
    expect(d[0]).toBe(0)
    expect(d[20]).toBe(200)
    expect(sectionDistances(3800, 4000)).toHaveLength(21)
    const short = sectionDistances(0, 150)
    expect(short).toHaveLength(16)
    expect(short[15]).toBe(150)
    expect(sectionDistances(0, 0.3)).toHaveLength(2)
    expect(sectionDistances(5, 5)).toEqual([])
  })
  it('limits the inside of a bend', () => {
    const at = (curvature: number) => ({ curvature, reachRightM: 500, reachLeftM: 500 })
    expect(clampLateral(400, at(0.01))).toBeCloseTo(80, 9)
    expect(clampLateral(-400, at(0.01))).toBe(-400)
    expect(clampLateral(3.5, at(0.5))).toBeCloseTo(1.6, 9)
    expect(clampLateral(-3.5, at(-0.5))).toBeCloseTo(-1.6, 9)
    expect(clampLateral(10, at(0))).toBe(10)
  })
  it('clampLateral applies reach', () => {
    expect(clampLateral(50, { curvature: 0, reachRightM: 20, reachLeftM: 400 })).toBe(20)
    expect(clampLateral(-50, { curvature: 0, reachRightM: 400, reachLeftM: 30 })).toBe(-30)
    expect(clampLateral(50, { curvature: 0, reachRightM: 20, reachLeftM: 400 }, { reach: false })).toBe(50)
  })
})

describe('buildStrip', () => {
  const opts = { innerM: -3.5, outerM: 3.5, dyM: 0 }
  it('straight road', () => {
    const m = buildStrip(straightPath(400), 0, 200, opts)
    expect(m.positions).toHaveLength(126)
    expect(m.indices).toHaveLength(120)
    expect(vertex(m, 0)).toEqual([-3.5, 0, 0])
    expect(vertex(m, 1)).toEqual([3.5, 0, 0])
    expect(vertex(m, 2)).toEqual([-3.5, 0, -10])
    expect(vertex(m, 41)).toEqual([3.5, 0, -200])
    for (let i = 0; i < 42; i++) {
      expect(m.normals[i * 3]).toBeCloseTo(0, 9)
      expect(m.normals[i * 3 + 1]).toBeCloseTo(1, 9)
      expect(m.normals[i * 3 + 2]).toBeCloseTo(0, 9)
    }
    for (const n of triNormals(m)) expect(n[1]).toBeGreaterThan(0)
    const low = buildStrip(straightPath(400), 0, 200, { ...opts, dyM: -2 })
    for (let i = 0; i < 42; i++) expect(low.positions[i * 3 + 1]).toBe(-2)
  })
  it('slope', () => {
    const m = buildStrip(straightPath(400, 5), 0, 200, opts)
    expect(m.normals[1]).toBeCloseTo(0.99875, 4)
    expect(m.normals[2]).toBeCloseTo(0.04994, 4)
    for (const n of triNormals(m)) expect(n[1]).toBeGreaterThan(0)
  })
  it('chunks join seamlessly, also on the circle', () => {
    for (const p of [straightPath(400), circlePath]) {
      const a = buildStrip(p, 0, 200, opts)
      const b = buildStrip(p, 200, 400, opts)
      for (let k = 0; k < 6; k++) expect(a.positions[a.positions.length - 6 + k]).toBeCloseTo(b.positions[k], 6)
    }
  })
  it('does not fold on the inside of a bend', () => {
    const inside = buildStrip(circlePath, 0, 200, { innerM: 3.5, outerM: 400, dyM: 0 })
    for (const n of triNormals(inside)) expect(n[1]).toBeGreaterThanOrEqual(0)
    const mirrored = buildStrip(mirrorPath, 0, 200, { innerM: -400, outerM: -3.5, dyM: 0 })
    for (const n of triNormals(mirrored)) expect(n[1]).toBeGreaterThanOrEqual(0)
    const distances = sectionDistances(0, 200)
    distances.forEach((d, k) => {
      const node = roadAt(circlePath, d)
      const [x, , z] = vertex(inside, k * 2 + 1)
      expect(Math.hypot(x - node.x, z - node.z)).toBeLessThanOrEqual(80 + 1e-4)
    })
  })
})

describe('buildDashes', () => {
  const p = straightPath(400)
  it('lays dashes along the road', () => {
    const a = buildDashes(p, 0, 200)
    expect(a.positions.length / 3).toBe(92)
    expect(a.indices).toHaveLength(138)
    expect(vertex(a, 0)[0]).toBeCloseTo(-0.1, 6)
    expect(vertex(a, 1)[0]).toBeCloseTo(0.1, 6)
    expect(vertex(a, 2)[2]).toBeCloseTo(-3, 6)
    expect(vertex(a, 0)[1]).toBeCloseTo(0.03, 6)
    const b = buildDashes(p, 200, 400)
    expect(b.positions.length / 12).toBe(22)
    expect(vertex(b, 0)[2]).toBeCloseTo(-207, 4)
    for (const n of [...triNormals(a), ...triNormals(b)]) expect(n[1]).toBeGreaterThan(0)
  })
  it('handles the end of the road', () => {
    const end = buildDashes(p, 396, 400)
    expect(end.positions.length / 12).toBe(1)
    expect(vertex(end, 0)[2]).toBeCloseTo(-396, 4)
    expect(vertex(end, 2)[2]).toBeCloseTo(-399, 4)
    const short = straightPath(398)
    const clamped = buildDashes(short, 396, 398)
    expect(clamped.positions.length / 12).toBe(1)
    expect(vertex(clamped, 0)[2]).toBeCloseTo(-396, 4)
    expect(vertex(clamped, 2)[2]).toBeCloseTo(-398, 4)
    for (const n of triNormals(clamped)) expect(n[1]).toBeGreaterThan(0)
  })
})

describe('boxMesh', () => {
  const unit = { cx: 0, cy: 0, cz: 0, sizeAlong: 1, sizeUp: 1, sizeAcross: 1, headingRad: 0, color: [0.1, 0.2, 0.3] as [number, number, number] }
  it('is a closed outward-facing box', () => {
    const m = boxMesh(unit)
    expect(m.positions.length / 3).toBe(24)
    expect(m.indices).toHaveLength(36)
    for (const v of m.positions) expect(Math.abs(v)).toBeCloseTo(0.5, 6)
    expect(m.colors).toHaveLength(72)
    for (let i = 0; i < 24; i++) expect(Array.from(m.colors!.slice(i * 3, i * 3 + 3))).toEqual([expect.closeTo(0.1, 5), expect.closeTo(0.2, 5), expect.closeTo(0.3, 5)])
    const tn = triNormals(m)
    for (let t = 0; t < tn.length; t++) {
      const i0 = m.indices[t * 3]
      const v = vertex(m, i0)
      expect(tn[t][0] * v[0] + tn[t][1] * v[1] + tn[t][2] * v[2]).toBeGreaterThan(0)
    }
  })
  it('turns with the heading', () => {
    const m = boxMesh({ ...unit, sizeAlong: 4, sizeAcross: 2, headingRad: Math.PI / 2 })
    const xs = range(24).map((i) => vertex(m, i)[0])
    const zs = range(24).map((i) => vertex(m, i)[2])
    expect(Math.max(...xs)).toBeCloseTo(2, 5)
    expect(Math.min(...xs)).toBeCloseTo(-2, 5)
    expect(Math.max(...zs)).toBeCloseTo(1, 5)
    expect(Math.min(...zs)).toBeCloseTo(-1, 5)
    const tn = triNormals(m)
    for (let t = 0; t < tn.length; t++) {
      const v = vertex(m, m.indices[t * 3])
      expect(tn[t][0] * v[0] + tn[t][1] * v[1] + tn[t][2] * v[2]).toBeGreaterThan(0)
    }
  })
})

describe('mergeMeshes', () => {
  it('offsets indices and validates colours', () => {
    const a = boxMesh({ cx: 0, cy: 0, cz: 0, sizeAlong: 1, sizeUp: 1, sizeAcross: 1, headingRad: 0, color: [1, 1, 1] })
    const b = boxMesh({ cx: 5, cy: 0, cz: 0, sizeAlong: 1, sizeUp: 1, sizeAcross: 1, headingRad: 0, color: [1, 1, 1] })
    const m = mergeMeshes([a, b])
    expect(m.positions.length / 3).toBe(48)
    expect(m.indices[36]).toBe(b.indices[0] + 24)
    const plain = buildStrip(straightPath(100), 0, 50, { innerM: -1, outerM: 1, dyM: 0 })
    expect(() => mergeMeshes([a, plain])).toThrow('Cannot merge')
    expect(mergeMeshes([]).positions).toHaveLength(0)
  })
})

describe('road strip ignores reach', () => {
  it('matches a path whose reach is forced to 500', () => {
    const source = outAndBack()
    const path = buildRoadPath(source)
    const full: RoadPath = { ...path, nodes: path.nodes.map((n) => ({ ...n, reachRightM: 500, reachLeftM: 500 })) }
    const road = { innerM: -3.5, outerM: 3.5, dyM: 0 }
    const a = buildStrip(path, 0, path.lengthM, { ...road, reach: false })
    const b = buildStrip(full, 0, path.lengthM, { ...road, reach: false })
    expect(Array.from(a.positions)).toEqual(Array.from(b.positions))
    expect(path.nodes.some((n) => n.reachRightM < 3.5 + 20)).toBe(true)
  })
})
