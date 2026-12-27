import { describe, expect, it } from 'vitest'
import { chunkCount } from '../chunks'
import { buildRoadPath, type RoadPath } from '../roadPath'
import { outAndBack } from '../testPaths.test-util'
import { placeBuildings, waterSide, waterfrontLayout } from './waterfrontLayout'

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

describe('helpers', () => {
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
  it('keeps buildings off the side that faces another part of the route', () => {
    const path = buildRoadPath(outAndBack())
    const all = (seed: number) => Array.from({ length: chunkCount(path.lengthM) }, (_, c) => placeBuildings(path, c, seed)).flat()
    const facing = all(12346).filter((b) => b.side === 1)
    const away = all(12345).filter((b) => b.side === -1)
    expect(away.length).toBeGreaterThan(20)
    expect(facing.length).toBeGreaterThan(0)
    expect(facing.length).toBeLessThan(away.length)
    const onLegs = facing.filter((b) => b.distanceM + b.lengthM <= 480 || b.distanceM >= 560)
    expect(onLegs.every((b) => b.setbackM + b.depthM <= 20)).toBe(true)
  })
  it('places the same buildings on a straight as with the reach forced to 500 m', () => {
    const forced: RoadPath = { ...straight4000, nodes: straight4000.nodes.map((n) => ({ ...n, reachRightM: 500, reachLeftM: 500 })) }
    for (const seed of [12345, 12346]) for (let c = 0; c < 20; c++) expect(placeBuildings(straight4000, c, seed)).toEqual(placeBuildings(forced, c, seed))
  })
  it('never overlaps, any seed', () => {
    for (let seed = 1; seed <= 5; seed++) {
      let prevEnd: number | null = null
      for (let c = 0; c < 20; c++) {
        const b = placeBuildings(straight4000, c, seed)
        for (const [i, p] of b.entries()) {
          expect(p.distanceM + p.lengthM).toBeLessThanOrEqual((c + 1) * 200 - 2 + 1e-9)
          for (const gap of i > 0 ? [p.distanceM - (b[i - 1].distanceM + b[i - 1].lengthM)] : []) expect(gap).toBeGreaterThanOrEqual(4)
        }
        const startGaps = b.length > 0 && prevEnd !== null ? [b[0].distanceM - prevEnd] : []
        for (const gap of startGaps) expect(gap).toBeGreaterThanOrEqual(4)
        if (b.length) prevEnd = b[b.length - 1].distanceM + b[b.length - 1].lengthM
      }
    }
  })
})

describe('waterfrontLayout', () => {
  it('is deterministic and independent of build order', () => {
    const a = waterfrontLayout(straight4000, 3, 12345)
    waterfrontLayout(straight4000, 7, 12345)
    const b = waterfrontLayout(straight4000, 3, 12345)
    expect(b).toEqual(a)
    const other = waterfrontLayout(straight4000, 3, 12346)
    expect(other.buildings).not.toEqual(a.buildings)
  })

  it('describes chunk 0 as today: road, land ground, promenade, water, dashes, placed buildings', () => {
    const layout = waterfrontLayout(straight4000, 0, 12345)
    expect(layout).toMatchObject({ index: 0, fromM: 0, toM: 200, dashes: true, waterSide: 1 })
    expect(layout.strips).toEqual([
      { kind: 'road', innerM: -3.5, outerM: 3.5, dyM: 0 },
      { kind: 'ground', innerM: -400, outerM: -3.5, dyM: -0.05 },
      { kind: 'promenade', innerM: 3.5, outerM: 10, dyM: -0.05 },
      { kind: 'water', innerM: 10, outerM: 400, dyM: -2 },
    ])
    expect(layout.buildings).toEqual(placeBuildings(straight4000, 0, 12345))
    expect(layout.buildings.length).toBeGreaterThan(0)
  })

  it('keeps strips off the road and the water on the water side', () => {
    for (const seed of [12345, 12346]) {
      const layout = waterfrontLayout(straight4000, 2, seed)
      for (const s of layout.strips) {
        expect(s.innerM).toBeLessThan(s.outerM)
        if (s.kind === 'road') continue
        expect(s.innerM >= 3.5 - 1e-9 || s.outerM <= -3.5 + 1e-9).toBe(true)
      }
      const water = layout.strips.find((s) => s.kind === 'water')!
      const promenade = layout.strips.find((s) => s.kind === 'promenade')!
      for (const s of [water, promenade]) expect(Math.sign(s.innerM + s.outerM)).toBe(layout.waterSide)
      for (const b of layout.buildings) expect(b.side).toBe(-layout.waterSide)
    }
  })

  it('handles a short last chunk and a path shorter than one chunk', () => {
    const last = waterfrontLayout(straight(3950), 19, 12345)
    expect(last.fromM).toBe(3800)
    expect(last.toM).toBeCloseTo(3950, 6)
    const short = waterfrontLayout(straight(100), 0, 12345)
    expect(short.toM).toBeCloseTo(100, 6)
  })
})
