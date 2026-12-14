import { describe, expect, it } from 'vitest'
import { buildRoute } from '../route/profile'
import { demoRoutePoints } from '../route/demo'
import { buildRoadPath, roadAt, roadSourceFromRoute, type RoadSource } from './roadPath'

const range = (n: number) => Array.from({ length: n }, (_, i) => i)

function src(points: { x: number; y: number; z: number }[], spacingM = 10): RoadSource {
  return { lengthM: (points.length - 1) * spacingM, spacingM, points }
}

const straight = src(range(11).map((i) => ({ x: 0, z: -10 * i, y: 0.5 * i })))
const circlePoints = range(17).map((i) => ({ x: 100 - 100 * Math.cos(0.1 * i), z: -100 * Math.sin(0.1 * i), y: 0 }))
const circle = src(circlePoints)
const mirror = src(circlePoints.map((p) => ({ ...p, x: -p.x })))

describe('buildRoadPath', () => {
  it('straight: heading 0, curvature 0, grade 5', () => {
    const path = buildRoadPath(straight)
    expect(path.nodes).toHaveLength(11)
    for (const n of path.nodes) {
      expect(n.headingRad).toBeCloseTo(0, 9)
      expect(n.curvature).toBeCloseTo(0, 9)
      expect(n.gradePct).toBeCloseTo(5, 9)
    }
    expect(path.nodes[5].x).toBeCloseTo(0, 9)
    expect(path.nodes[5].y).toBeCloseTo(2.5, 9)
    expect(path.nodes[5].z).toBeCloseTo(-50, 9)
  })

  it('circle turns right with positive curvature, mirror is negative', () => {
    const c = buildRoadPath(circle).nodes[8]
    expect(c.headingRad).toBeCloseTo(0.8, 6)
    expect(c.curvature).toBeCloseTo(0.01, 6)
    const m = buildRoadPath(mirror).nodes[8]
    expect(m.headingRad).toBeCloseTo(-0.8, 6)
    expect(m.curvature).toBeCloseTo(-0.01, 6)
  })

  it('end nodes take the full-window curvature and grade', () => {
    const c = buildRoadPath(circle).nodes
    for (const n of c) expect(n.curvature).toBeCloseTo(0.01, 6)
    const m = buildRoadPath(mirror).nodes
    for (const n of m) expect(n.curvature).toBeCloseTo(-0.01, 6)
    // grade of a parabola-like profile: ends equal their neighbour, not the one-sided slope
    const hill = buildRoadPath(src(range(11).map((i) => ({ x: 0, z: -10 * i, y: i * i }))))
    expect(hill.nodes[0].gradePct).toBe(hill.nodes[1].gradePct)
    expect(hill.nodes[10].gradePct).toBe(hill.nodes[9].gradePct)
  })

  it('end nodes take the full-window heading', () => {
    const c = buildRoadPath(circle).nodes
    c.forEach((n, i) => expect(n.headingRad).toBeCloseTo(0.1 * i, 6))
    const m = buildRoadPath(mirror).nodes
    m.forEach((n, i) => expect(n.headingRad).toBeCloseTo(-0.1 * i, 6))
    // short paths (< 9 nodes) keep the one-sided values
    const short = buildRoadPath(src(circlePoints.slice(0, 8)))
    expect(short.nodes[0].headingRad).not.toBeCloseTo(0, 3)
  })

  it('stationary and duplicate points stay finite and reuse the previous heading', () => {
    const dup = src(straight.points.flatMap((p) => [p, { ...p }]))
    const path = buildRoadPath(dup)
    for (const n of path.nodes) for (const v of Object.values(n)) expect(Number.isFinite(v)).toBe(true)
    const stationary = buildRoadPath(src([{ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }]))
    expect(stationary.nodes.map((n) => n.headingRad)).toEqual([0, 0, 0])
    const paused = buildRoadPath(src([...range(4).map((i) => ({ x: 0, y: 0, z: -10 * i })), ...range(8).map(() => ({ x: 0, y: 0, z: -30 }))]))
    const last = paused.nodes[paused.nodes.length - 1]
    expect(last.headingRad).toBe(paused.nodes[paused.nodes.length - 2].headingRad)
  })

  it('hairpin stays finite', () => {
    const hairpin = src([
      { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -10 }, { x: 5, y: 0, z: -15 }, { x: 10, y: 0, z: -10 }, { x: 10, y: 0, z: 0 },
    ])
    const path = buildRoadPath(hairpin)
    for (const n of path.nodes) for (const v of Object.values(n)) expect(Number.isFinite(v)).toBe(true)
  })

  it('throws for fewer than 2 points', () => {
    expect(() => buildRoadPath({ lengthM: 0, spacingM: 10, points: [{ x: 0, y: 0, z: 0 }] })).toThrow('at least 2 points')
  })
})

describe('roadAt', () => {
  const path = buildRoadPath(straight)

  it('interpolates and clamps', () => {
    const mid = roadAt(path, 5)
    expect(mid.z).toBeCloseTo(-5, 9)
    expect(mid.y).toBeCloseTo(0.25, 9)
    expect(roadAt(path, -10)).toEqual(path.nodes[0])
    expect(roadAt(path, 9999)).toEqual(path.nodes[10])
    expect(roadAt(path, NaN)).toEqual(path.nodes[0])
  })

  it('interpolates heading along the shortest arc', () => {
    const south = range(8).map((i) => ({ x: 0, y: 0, z: 10 * i }))
    const west = range(8).map((i) => ({ x: -0.998 * (i + 1), y: 0, z: 70 + 9.95 * (i + 1) }))
    const bend = buildRoadPath(src([...south, ...west]))
    for (let d = 0; d <= bend.lengthM; d += 3) {
      expect(Math.cos(roadAt(bend, d).headingRad)).toBeLessThan(-0.99)
    }
  })
})

describe('roadSourceFromRoute', () => {
  it('projects the demo route onto a due-north road', () => {
    const route = buildRoute('d', demoRoutePoints())
    const source = roadSourceFromRoute(route)
    expect(source.points).toHaveLength(route.samples.length)
    expect(source.points[0]).toEqual({ x: 0, y: 100, z: 0 })
    source.points.forEach((p, i) => expect(p.y).toBe(route.samples[i].eleM))
    const path = buildRoadPath(source)
    for (const n of path.nodes) expect(n.headingRad).toBeCloseTo(0, 6)
    expect(path.nodes[path.nodes.length - 1].z).toBeCloseTo(-route.lengthM, 0)
  })
})
