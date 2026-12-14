import { describe, expect, it } from 'vitest'
import { buildRoute, routeAt, RouteError } from './profile'
import type { GpxPoint, Route } from './types'

function line(n: number, dLat: number, ele: (i: number) => number | null): GpxPoint[] {
  return Array.from({ length: n }, (_, i) => ({ lat: i * dLat, lon: 0, eleM: ele(i) }))
}

const maxAbsGrade = (r: Route) => Math.max(...r.samples.map((s) => Math.abs(s.gradePct)))
const SPARSE = 0.0009
const DENSE = 0.0001

describe('buildRoute', () => {
  it('straight 5% climb', () => {
    const r = buildRoute('t', line(11, SPARSE, (i) => 100 + 5 * i))
    expect(r.lengthM).toBeGreaterThan(999.75)
    expect(r.lengthM).toBeLessThan(1001.75)
    for (const s of r.samples) {
      expect(s.gradePct).toBeGreaterThan(4.9)
      expect(s.gradePct).toBeLessThan(5.1)
    }
    expect(r.ascentM).toBeGreaterThan(49)
    expect(r.ascentM).toBeLessThan(51)
    expect(r.descentM).toBeCloseTo(0, 6)
    for (let i = 1; i < r.samples.length; i++) {
      expect(r.samples[i].distanceM - r.samples[i - 1].distanceM).toBeCloseTo(r.spacingM, 6)
    }
    expect(r.spacingM).toBeGreaterThan(9)
    expect(r.spacingM).toBeLessThanOrEqual(10)
    expect(r.samples[r.samples.length - 1].distanceM).toBe(r.lengthM)
  })

  const flatOut = (name: string, pts: GpxPoint[]) =>
    // oxlint-disable-next-line vitest/valid-title -- table helper: the title is its parameter
    it(name, () => {
      const r = buildRoute('t', pts)
      expect(maxAbsGrade(r)).toBeLessThan(0.1)
      expect(r.ascentM).toBeLessThan(0.1)
    })
  const at = (set: number[], v: number, base = 100) => (i: number) => (set.includes(i) ? v : base)

  flatOut('sparse spike is removed', line(21, SPARSE, at([10], 150)))
  flatOut('sparse dip is removed', line(21, SPARSE, at([10], 50)))
  flatOut('dense spike is removed', line(100, DENSE, at([50], 150)))
  flatOut('dense run of two is removed', line(100, DENSE, at([50, 51], 150)))
  flatOut('dense run of three is removed', line(100, DENSE, at([50, 51, 52], 150)))
  flatOut('bad first point', line(21, SPARSE, at([0], 150)))
  flatOut('bad last point', line(21, SPARSE, at([20], 150)))
  flatOut('bad first two points', line(21, SPARSE, at([0, 1], 150)))
  flatOut('bad first three points', line(21, SPARSE, at([0, 1, 2], 150)))
  flatOut('bad last two points', line(21, SPARSE, at([19, 20], 150)))
  flatOut('bad last three points', line(21, SPARSE, at([18, 19, 20], 150)))
  flatOut('dense bad tail of three', line(100, DENSE, at([97, 98, 99], 150)))
  flatOut('dense bad head of two (dip)', line(100, DENSE, at([0, 1], 40)))

  it('a very large route neither overflows the stack nor is slow (min/max, missing elevation)', () => {
    const pts = line(250_000, DENSE, (i) => (i % 2 === 0 ? 100 + (i % 50) : null))
    const r = buildRoute('big', pts)
    expect(r.samples.length).toBeGreaterThan(200_000)
    expect(r.minEleM).toBeLessThanOrEqual(r.maxEleM)
    expect(Number.isFinite(r.minEleM)).toBe(true)
  })

  it('keeps a real sparse crest', () => {
    const r = buildRoute('t', line(21, SPARSE, (i) => 100 + 8 * Math.min(i, 20 - i)))
    expect(r.maxEleM).toBeGreaterThan(176)
    expect(r.maxEleM).toBeLessThan(180.1)
    expect(maxAbsGrade(r)).toBeGreaterThan(7.5)
    expect(maxAbsGrade(r)).toBeLessThan(8.5)
    expect(r.ascentM).toBeGreaterThan(70)
    expect(r.ascentM).toBeLessThan(80)
  })

  it('keeps a steep consistent ramp', () => {
    const r = buildRoute('t', line(11, SPARSE, (i) => 100 + 30 * i))
    expect(r.ascentM).toBeGreaterThan(295)
    expect(r.ascentM).toBeLessThan(305)
    for (const s of r.samples) {
      expect(s.gradePct).toBeGreaterThan(29)
      expect(s.gradePct).toBeLessThanOrEqual(30)
    }
  })

  it('caps a 100% wall at 30%', () => {
    const r = buildRoute('t', line(7, 0.00018, (i) => 100 + 20 * i))
    expect(Math.abs(r.lengthM - 120.1)).toBeLessThan(1)
    for (const s of r.samples) expect(s.gradePct).toBeCloseTo(30, 5)
  })

  it('handles repeated points', () => {
    const base = line(11, SPARSE, (i) => 100 + 5 * i)
    const ref = buildRoute('t', base)
    const r = buildRoute('t', base.flatMap((p) => [p, { ...p }]))
    expect(Math.abs(r.lengthM - ref.lengthM)).toBeLessThan(0.5)
    for (const s of r.samples) {
      for (const v of [s.distanceM, s.eleM, s.gradePct, s.lat, s.lon]) expect(Number.isNaN(v)).toBe(false)
    }
  })

  it('handles no elevation', () => {
    const r = buildRoute('t', line(20, DENSE, () => null))
    expect(r.hasElevation).toBe(false)
    for (const s of r.samples) {
      expect(s.gradePct).toBe(0)
      expect(s.eleM).toBe(0)
    }
  })

  it('interpolates missing elevation', () => {
    const r = buildRoute('t', line(11, SPARSE, (i) => (i === 5 ? null : 100 + 5 * i)))
    for (const s of r.samples) expect(Number.isFinite(s.eleM)).toBe(true)
    const s = r.samples.reduce((best, x) => (Math.abs(x.distanceM - 500) < Math.abs(best.distanceM - 500) ? x : best))
    expect(Math.abs(s.eleM - 125)).toBeLessThan(1)
  })

  it('descents have negative grade', () => {
    const r = buildRoute('t', line(11, SPARSE, (i) => 200 - 5 * i))
    for (const s of r.samples) expect(Math.abs(s.gradePct + 5)).toBeLessThan(0.1)
    expect(Math.abs(r.descentM - 50)).toBeLessThan(1)
    expect(r.ascentM).toBeCloseTo(0, 6)
  })

  it('rejects routes that are too short', () => {
    expect(() => buildRoute('t', line(2, 0.0004, () => 100))).toThrow(RouteError)
    expect(() => buildRoute('t', line(2, 0.0004, () => 100))).toThrow(/too short/)
    expect(() => buildRoute('t', line(1, 0.0004, () => 100))).toThrow(RouteError)
  })
})

describe('routeAt', () => {
  const r = buildRoute('t', line(11, SPARSE, (i) => 100 + 5 * i))
  it('clamps to the ends', () => {
    expect(routeAt(r, 0).eleM).toBe(r.samples[0].eleM)
    expect(routeAt(r, 99999).eleM).toBe(r.samples[r.samples.length - 1].eleM)
    expect(routeAt(r, -5).lat).toBe(r.samples[0].lat)
  })
  it('interpolates', () => {
    expect(Math.abs(routeAt(r, 505).eleM - 125.23)).toBeLessThan(0.5)
  })
})
