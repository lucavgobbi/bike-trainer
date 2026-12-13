import { describe, expect, it } from 'vitest'
import { triangleCount, type MeshArrays } from './meshArrays'
import { buildRoadPath, type RoadPath } from './roadPath'
import { hexToLinearRgb, placeBuildings, waterSide, waterfront } from './waterfront'

const range = (n: number) => Array.from({ length: n }, (_, i) => i)
const straight = (lengthM: number): RoadPath => {
  const n = Math.ceil(lengthM / 10)
  const spacing = lengthM / n
  return buildRoadPath({ lengthM, spacingM: spacing, points: range(n + 1).map((i) => ({ x: 0, y: 0, z: -spacing * i })) })
}
const straight4000 = straight(4000)
const withCurvature = (p: RoadPath, k: number): RoadPath => ({ ...p, nodes: p.nodes.map((n) => ({ ...n, curvature: k })) })

function close(actual: object, expected: Record<string, number>) {
  for (const [k, v] of Object.entries(expected)) expect((actual as Record<string, number>)[k]).toBeCloseTo(v, 3)
}

function triNormals(m: MeshArrays) {
  const p = m.positions
  const out: number[][] = []
  for (let t = 0; t < m.indices.length; t += 3) {
    const [i0, i1, i2] = [m.indices[t] * 3, m.indices[t + 1] * 3, m.indices[t + 2] * 3]
    const a = [p[i1] - p[i0], p[i1 + 1] - p[i0 + 1], p[i1 + 2] - p[i0 + 2]]
    const b = [p[i2] - p[i0], p[i2 + 1] - p[i0 + 1], p[i2 + 2] - p[i0 + 2]]
    out.push([a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]])
  }
  return out
}

describe('helpers', () => {
  it('converts colours', () => {
    expect(hexToLinearRgb(0xffffff)).toEqual([1, 1, 1])
    expect(hexToLinearRgb(0xff0000)).toEqual([1, 0, 0])
    for (const c of hexToLinearRgb(0x808080)) expect(c).toBeCloseTo(0.2159, 4)
  })
  it('picks the water side from the seed', () => {
    expect(waterSide(12345)).toBe(1)
    expect(waterSide(12346)).toBe(-1)
  })
})

describe('placeBuildings fixtures', () => {
  it('seed 12345 chunk 0', () => {
    const b = placeBuildings(straight4000, 0, 12345)
    expect(b).toHaveLength(9)
    close(b[0], { distanceM: 3.03, lengthM: 9.63, depthM: 9.549, heightM: 19.785, setbackM: 12.921, colorIndex: 4 })
    expect(b[0].side).toBe(-1)
    close(b[1], { distanceM: 22.973, lengthM: 14.404, depthM: 12.745, heightM: 26.589, setbackM: 11.644, colorIndex: 1 })
  })
  it('seed 12345 chunk 1', () => {
    const b = placeBuildings(straight4000, 1, 12345)
    expect(b).toHaveLength(8)
    close(b[0], { distanceM: 209.248, lengthM: 13.309, depthM: 15.351, heightM: 27.467, setbackM: 10.065, colorIndex: 3 })
  })
  it('seed 12346 chunk 0', () => {
    const b = placeBuildings(straight4000, 0, 12346)
    expect(b).toHaveLength(8)
    close(b[0], { distanceM: 12.066, lengthM: 10.772, depthM: 8.471, heightM: 9.651, setbackM: 10.811, colorIndex: 5 })
    expect(b[0].side).toBe(1)
  })
  it('skips buildings on the inside of bends', () => {
    expect(placeBuildings(withCurvature(straight4000, 0.05), 0, 12345)).toHaveLength(9)
    expect(placeBuildings(withCurvature(straight4000, -0.05), 0, 12345)).toHaveLength(0)
    expect(placeBuildings(withCurvature(straight4000, 0.05), 0, 12346)).toHaveLength(0)
    expect(placeBuildings(withCurvature(straight4000, -0.05), 0, 12346)).toHaveLength(8)
  })
  it('never overlaps, any seed', () => {
    for (let seed = 1; seed <= 5; seed++) {
      let prevEnd: number | null = null
      for (let c = 0; c < 20; c++) {
        const b = placeBuildings(straight4000, c, seed)
        b.forEach((p, i) => {
          if (i > 0) expect(p.distanceM - (b[i - 1].distanceM + b[i - 1].lengthM)).toBeGreaterThanOrEqual(4)
          expect(p.distanceM + p.lengthM).toBeLessThanOrEqual((c + 1) * 200 - 2 + 1e-9)
        })
        if (b.length) {
          if (prevEnd !== null) expect(b[0].distanceM - prevEnd).toBeGreaterThanOrEqual(4)
          prevEnd = b[b.length - 1].distanceM + b[b.length - 1].lengthM
        }
      }
    }
  })
})

describe('waterfront.buildChunk', () => {
  it('is deterministic and independent of build order', () => {
    const a = waterfront.buildChunk(straight4000, 3, 12345)
    waterfront.buildChunk(straight4000, 7, 12345)
    const b = waterfront.buildChunk(straight4000, 3, 12345)
    expect(b).toEqual(a)
    const other = waterfront.buildChunk(straight4000, 3, 12346)
    expect(other[3].mesh.positions).not.toEqual(a[3].mesh.positions)
  })

  it('builds the expected layers for chunk 0', () => {
    const layers = waterfront.buildChunk(straight4000, 0, 12345)
    expect(layers.map((l) => l.key)).toEqual(['road', 'ground', 'water', 'buildings', 'markings'])
    const counts = Object.fromEntries(layers.map((l) => [l.key, l.mesh.positions.length / 3]))
    expect(counts).toEqual({ road: 42, ground: 84, water: 42, buildings: 216, markings: 92 })
    let tris = 0
    for (const { key, mesh } of layers) {
      tris += triangleCount(mesh)
      for (const v of mesh.positions) expect(Number.isFinite(v)).toBe(true)
      for (const i of mesh.indices) expect(i).toBeLessThan(mesh.positions.length / 3)
      if (['road', 'ground', 'water'].includes(key)) for (const n of triNormals(mesh)) expect(n[1]).toBeGreaterThan(0)
    }
    expect(tris).toBeLessThanOrEqual(2000)
    const buildings = layers[3].mesh.positions
    for (let i = 0; i < buildings.length; i += 3) expect(buildings[i]).toBeLessThanOrEqual(-10 + 1e-4)
    const water = layers[2].mesh.positions
    for (let i = 0; i < water.length; i += 3) {
      expect(water[i]).toBeGreaterThanOrEqual(10 - 1e-4)
      expect(water[i + 1]).toBeCloseTo(-2, 6)
    }
  })

  it('handles a short last chunk and a path shorter than one chunk', () => {
    const last = waterfront.buildChunk(straight(3950), 19, 12345)
    for (const l of last) for (const v of l.mesh.positions) expect(Number.isFinite(v)).toBe(true)
    expect(last[0].mesh.positions.length).toBeGreaterThan(0)
    const short = waterfront.buildChunk(straight(100), 0, 12345)
    const z = Array.from(short[0].mesh.positions).filter((_, i) => i % 3 === 2)
    expect(Math.min(...z)).toBeCloseTo(-100, 4)
  })

  it('has one material spec per layer', () => {
    const m = waterfront.materials
    expect(Object.keys(m).sort()).toEqual(['buildings', 'ground', 'markings', 'road', 'water'])
    expect(m.buildings.color).toBe(0xffffff)
    expect(m.buildings.vertexColors).toBe(true)
    expect(m.ground.polygonOffset?.factor).not.toBe(0)
    expect(m.ground.polygonOffset?.units).not.toBe(0)
    expect(m.markings.polygonOffset?.factor).not.toBe(0)
    expect(m.markings.polygonOffset?.units).not.toBe(0)
    for (const l of waterfront.buildChunk(straight4000, 0, 1)) expect(m[l.key]).toBeDefined()
    expect(waterfront.id).toBe('waterfront')
  })
})
