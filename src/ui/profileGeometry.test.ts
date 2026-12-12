import { describe, expect, it } from 'vitest'
import { buildProfileGeometry } from './profileGeometry'
import { makeRoute } from './profileGeometry.test-util'

describe('buildProfileGeometry', () => {
  it('maps distance and elevation into the box', () => {
    const g = buildProfileGeometry(makeRoute([100, 200], 1000), { width: 1000, height: 100 })
    expect(g.xOf(0)).toBe(0)
    expect(g.xOf(1000)).toBe(1000)
    expect(g.xOf(500)).toBe(500)
    expect(g.xOf(-5)).toBe(0)
    expect(g.xOf(5000)).toBe(1000)
    expect(g.yOf(200)).toBeLessThan(g.yOf(100))
    for (const p of g.points) {
      expect(p.y).toBeGreaterThanOrEqual(0)
      expect(p.y).toBeLessThanOrEqual(100)
    }
  })

  it('a flat route stays flat: span at least 50 m, centred', () => {
    const g = buildProfileGeometry(makeRoute([100, 100, 100], 500), { width: 1000, height: 100 })
    expect(g.maxEleM - g.minEleM).toBeGreaterThanOrEqual(50)
    expect(Math.abs(g.yOf(100) - 50)).toBeLessThanOrEqual(1)
  })

  it('decimates to maxPoints and keeps both ends', () => {
    const eles = Array.from({ length: 5000 }, (_, i) => 100 + (i % 7))
    const g = buildProfileGeometry(makeRoute(eles, 50000), { width: 1000, height: 200, maxPoints: 600 })
    expect(g.points.length).toBeLessThanOrEqual(600)
    expect(g.points[0].x).toBe(0)
    expect(g.points[g.points.length - 1].x).toBe(1000)
  })
})
