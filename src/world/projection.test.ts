import { describe, expect, it } from 'vitest'
import { makeProjection } from './projection'

function haversineM(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const rad = Math.PI / 180
  const dLat = (lat2 - lat1) * rad
  const dLon = (lon2 - lon1) * rad
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2
  return 2 * 6_371_000 * Math.asin(Math.sqrt(a))
}

describe('makeProjection', () => {
  const proj = makeProjection(51.5, -0.1)

  it('maps north to −z', () => {
    const p = proj.toLocal(51.501, -0.1)
    expect(p.x).toBeCloseTo(0, 9)
    expect(p.z).toBeCloseTo(-111.1949, 3)
  })

  it('maps east to +x, scaled by cos(lat)', () => {
    const p = proj.toLocal(51.5, -0.099)
    expect(p.x).toBeCloseTo(69.2205, 3)
    expect(p.z).toBeCloseTo(0, 9)
  })

  it('maps the origin to 0,0', () => {
    expect(proj.toLocal(51.5, -0.1)).toEqual({ x: 0, z: 0 })
  })

  it('agrees with haversine within 0.5%', () => {
    const p = proj.toLocal(51.54, -0.04)
    const local = Math.hypot(p.x, p.z)
    const hav = haversineM(51.5, -0.1, 51.54, -0.04)
    expect(Math.abs(local - hav) / hav).toBeLessThan(0.005)
  })
})
