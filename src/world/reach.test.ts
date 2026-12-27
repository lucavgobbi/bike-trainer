import { describe, expect, it } from 'vitest'
import { buildRoadPath, roadAt, type RoadNode, type RoadSource } from './roadPath'
import { computeReach, MAX_REACH_M } from './reach'

type P = { x: number; y: number; z: number }
const range = (n: number) => Array.from({ length: n }, (_, i) => i)

function src(points: P[], spacingM = 10): RoadSource {
  return { lengthM: (points.length - 1) * spacingM, spacingM, points }
}

/** 500 m north at x=0, a 40 m-diameter semicircle, 500 m south at x=40. */
function outAndBack(): RoadSource {
  const pts: P[] = range(51).map((i) => ({ x: 0, y: 0, z: -10 * i }))
  for (let k = 1; k < 6; k++) {
    const a = (Math.PI * k) / 6
    pts.push({ x: 20 - 20 * Math.cos(a), y: 0, z: -500 - 20 * Math.sin(a) })
  }
  for (let i = 0; i <= 50; i++) pts.push({ x: 40, y: 0, z: -500 + 10 * i })
  return src(pts)
}

const median = (v: number[]) => v.toSorted((a, b) => a - b)[v.length >> 1]

describe('computeReach', () => {
  it('straight road reaches 400 m both sides', () => {
    const path = buildRoadPath(src(range(101).map((i) => ({ x: 0, y: 0, z: -10 * i }))))
    for (const n of path.nodes) {
      expect(n.reachRightM).toBe(400)
      expect(n.reachLeftM).toBe(400)
    }
  })

  it('noisy straight keeps wide reach', () => {
    const path = buildRoadPath(src(range(101).map((i) => ({ x: i % 2 ? -0.5 : 0.5, y: 0, z: -10 * i }))))
    const all = path.nodes.flatMap((n) => [n.reachRightM, n.reachLeftM])
    console.log(`noisy straight: min ${Math.min(...all).toFixed(1)} median ${median(all).toFixed(1)}`)
    expect(Math.min(...all)).toBeGreaterThanOrEqual(20)
    expect(median(all)).toBeGreaterThanOrEqual(100)
  })

  it('out-and-back legs 40 m apart meet midway', () => {
    const path = buildRoadPath(outAndBack())
    let checked = 0
    for (const n of path.nodes) {
      const onLeg = n.x < 1 || n.x > 39
      const farFromTurn = Math.abs(n.z + 500) > 60
      if (!onLeg || !farFromTurn) continue
      checked++
      expect(Math.abs(n.reachRightM - 20)).toBeLessThanOrEqual(1)
      expect(n.reachLeftM).toBe(400)
    }
    expect(checked).toBeGreaterThan(50)
  })

  it('L-turn trims the inside before the corner', () => {
    // 300 m east to the vertex, rounded with a ~15 m radius, then 300 m north
    const pts: P[] = range(29).map((i) => ({ x: 10 * i, y: 0, z: 0 }))
    for (let k = 1; k < 5; k++) {
      const a = (Math.PI / 2) * (k / 5)
      pts.push({ x: 285 + 15 * Math.sin(a), y: 0, z: -15 + 15 * Math.cos(a) })
    }
    for (let i = 0; i <= 30; i++) pts.push({ x: 300, y: 0, z: -15 - 10 * i })
    const path = buildRoadPath(src(pts))
    const node = path.nodes[25] // x = 250, 50 m before the vertex; heading east, left is the inside
    expect(node.x).toBeCloseTo(250, 6)
    expect(node.reachLeftM).toBeLessThan(60)
    expect(node.reachRightM).toBe(400)
  })

  it('reach is independent of build order', () => {
    const nodes = buildRoadPath(outAndBack()).nodes
    const copy = (): RoadNode[] => nodes.map((n) => ({ ...n }))
    const a = copy()
    const b = copy()
    computeReach(a)
    computeReach(b)
    expect(a.map((n) => [n.reachRightM, n.reachLeftM])).toEqual(b.map((n) => [n.reachRightM, n.reachLeftM]))
    expect(a.map((n) => [n.reachRightM, n.reachLeftM])).toEqual(nodes.map((n) => [n.reachRightM, n.reachLeftM]))
  })

  it('100 km route computes fast', () => {
    // 100 legs of 1 km, 200 m apart: ~10,000 nodes
    const pts: P[] = []
    for (let leg = 0; leg < 101; leg++) {
      const dir = leg % 2 ? 1 : -1
      for (let i = 0; i < 100; i++) pts.push({ x: leg * 200, y: 0, z: dir === -1 ? -10 * i : -1000 + 10 * i })
    }
    const path = buildRoadPath(src(pts))
    expect(path.nodes.length).toBeGreaterThan(10000)
    const t0 = performance.now()
    computeReach(path.nodes)
    const ms = performance.now() - t0
    console.log(`reach for ${path.nodes.length} nodes (${(path.lengthM / 1000).toFixed(0)} km): ${ms.toFixed(0)} ms`)
    expect(ms).toBeLessThan(1000)
  })
})

describe('roadAt reach', () => {
  it('interpolates reach', () => {
    const path = buildRoadPath(src(range(5).map((i) => ({ x: 0, y: 0, z: -10 * i }))))
    path.nodes[1].reachRightM = 10
    path.nodes[2].reachRightM = 20
    path.nodes[1].reachLeftM = 30
    path.nodes[2].reachLeftM = 50
    const mid = roadAt(path, 15)
    expect(mid.reachRightM).toBeCloseTo(15, 9)
    expect(mid.reachLeftM).toBeCloseTo(40, 9)
    expect(MAX_REACH_M).toBe(400)
  })
})
