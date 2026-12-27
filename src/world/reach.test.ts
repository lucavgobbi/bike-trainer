import { describe, expect, it } from 'vitest'
import { buildRoadPath, roadAt, type RoadNode } from './roadPath'
import { computeReach, MAX_REACH_M } from './reach'
import { FAR_M as COUNTRYSIDE_FAR_M } from './engines/modern/themes/countryside/layout'
import { FAR_M as WATERFRONT_FAR_M } from './themes/waterfrontLayout'
import { lTurn, outAndBack, range, src, type P } from './testPaths.test-util'

describe('computeReach', () => {
  it('straight road reaches the maximum both sides', () => {
    const path = buildRoadPath(src(range(101).map((i) => ({ x: 0, y: 0, z: -10 * i }))))
    for (const n of path.nodes) {
      expect(n.reachRightM).toBe(MAX_REACH_M)
      expect(n.reachLeftM).toBe(MAX_REACH_M)
    }
  })

  it('noisy straight is never trimmed: no other road is crossed', () => {
    const path = buildRoadPath(src(range(101).map((i) => ({ x: i % 2 ? -0.5 : 0.5, y: 0, z: -10 * i }))))
    for (const n of path.nodes) {
      expect(n.reachRightM).toBe(MAX_REACH_M)
      expect(n.reachLeftM).toBe(MAX_REACH_M)
    }
  })

  it('a gentle bend far from anything is not trimmed by reach', () => {
    const R = 300
    const pts: P[] = range(20).map((i) => ({ x: 0, y: 0, z: -10 * i }))
    for (let k = 1; k <= 47; k++) {
      const a = (k * 10) / R
      pts.push({ x: R - R * Math.cos(a), y: 0, z: -190 - R * Math.sin(a) })
    }
    const path = buildRoadPath(src(pts))
    for (const n of path.nodes) {
      // the bend turns right (+x): the outside is left
      expect(n.reachLeftM).toBe(MAX_REACH_M)
      expect(n.reachRightM === MAX_REACH_M || n.reachRightM >= 0.8 * R).toBe(true)
    }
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
      expect(n.reachLeftM).toBe(MAX_REACH_M)
    }
    expect(checked).toBeGreaterThan(50)
  })

  it('L-turn is not trimmed by its own corner', () => {
    const path = buildRoadPath(lTurn())
    const node = path.nodes[25] // x = 250, 50 m before the vertex; heading east, left is the inside
    expect(node.x).toBeCloseTo(250, 6)
    expect(node.reachLeftM).toBeGreaterThanOrEqual(12) // the bend's own fold guard (0.8/κ) is clampLateral's job
    expect(node.reachRightM).toBe(MAX_REACH_M)
  })

  it('out-and-back legs 8 m apart with offset node phases face at half the gap', () => {
    // the return leg's nodes sit 5 m along from the outbound leg's
    const pts: P[] = range(41).map((i) => ({ x: 0, y: 0, z: -10 * i }))
    pts.push({ x: 4, y: 0, z: -405 })
    for (let i = 0; i <= 40; i++) pts.push({ x: 8, y: 0, z: -400 + 10 * i - 5 })
    const path = buildRoadPath(src(pts))
    const facing = path.nodes.filter((n) => n.z <= -100 && n.z >= -300 && (n.x < 1 || n.x > 7))
    expect(facing.length).toBeGreaterThan(30)
    for (const n of facing) expect(Math.abs(n.reachRightM - 4)).toBeLessThanOrEqual(0.3)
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
    expect(MAX_REACH_M).toBe(500)
  })

  it('MAX_REACH_M exceeds every theme\'s far strip edge', () => {
    expect(MAX_REACH_M).toBeGreaterThan(COUNTRYSIDE_FAR_M)
    expect(MAX_REACH_M).toBeGreaterThan(WATERFRONT_FAR_M)
  })
})
