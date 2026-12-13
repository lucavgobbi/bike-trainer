import { describe, expect, it } from 'vitest'
import { buildRoute } from '../route/profile'
import { demoRoutePoints } from '../route/demo'
import { hashString, mixSeed, mulberry32, routeSeed } from './rng'

describe('mulberry32', () => {
  it('matches known values', () => {
    const r1 = mulberry32(1)
    expect(r1()).toBeCloseTo(0.6270739405881613, 12)
    expect(r1()).toBeCloseTo(0.002735721180215478, 12)
    expect(r1()).toBeCloseTo(0.5274470399599522, 12)
    const r0 = mulberry32(0)
    expect(r0()).toBeCloseTo(0.26642920868471265, 12)
    expect(r0()).toBeCloseTo(0.0003297457005828619, 12)
  })
  it('is repeatable and in [0, 1)', () => {
    const a = mulberry32(42)
    const b = mulberry32(42)
    for (let i = 0; i < 1000; i++) {
      const v = a()
      expect(v).toBe(b())
      expect(v).toBeGreaterThanOrEqual(0)
      expect(v).toBeLessThan(1)
    }
  })
})

describe('hashString / mixSeed', () => {
  it('hashes FNV-1a', () => {
    expect(hashString('abc')).toBe(0x1a47e90b)
    expect(hashString('')).toBe(0x811c9dc5)
    expect(hashString('a')).toBe(0xe40c292c)
  })
  it('mixes seeds', () => {
    expect(mixSeed(12345, 0)).toBe(2654423432)
    expect(mixSeed(12345, 1)).toBe(1013891931)
  })
})

describe('routeSeed', () => {
  const route = buildRoute('demo', demoRoutePoints())
  it('is stable and sensitive to name and start', () => {
    expect(routeSeed(route)).toBe(routeSeed(route))
    expect(routeSeed({ ...route, name: 'other' })).not.toBe(routeSeed(route))
    const moved = { ...route, samples: [{ ...route.samples[0], lat: route.samples[0].lat + 0.001 }, ...route.samples.slice(1)] }
    expect(routeSeed(moved)).not.toBe(routeSeed(route))
  })
  it('is a 32-bit unsigned integer', () => {
    const s = routeSeed(route)
    expect(Number.isInteger(s)).toBe(true)
    expect(s).toBeGreaterThanOrEqual(0)
    expect(s).toBeLessThan(2 ** 32)
  })
})
