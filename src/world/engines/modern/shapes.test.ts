import { describe, expect, it } from 'vitest'
import type { MeshArrays } from '../../meshArrays'
import { coneMesh, gableRoofMesh, tubeMesh } from './shapes'

/** Every triangle's geometric normal must agree with its vertex normals (so front faces face out). */
function windingAgrees(m: MeshArrays): boolean {
  for (let t = 0; t < m.indices.length; t += 3) {
    const [i0, i1, i2] = [m.indices[t] * 3, m.indices[t + 1] * 3, m.indices[t + 2] * 3]
    const p = m.positions
    const a = [p[i1] - p[i0], p[i1 + 1] - p[i0 + 1], p[i1 + 2] - p[i0 + 2]]
    const b = [p[i2] - p[i0], p[i2 + 1] - p[i0 + 1], p[i2 + 2] - p[i0 + 2]]
    const n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
    const v = m.normals
    if (n[0] * v[i0] + n[1] * v[i0 + 1] + n[2] * v[i0 + 2] <= 0) return false
  }
  return true
}

describe('shapes', () => {
  it('gable roof: faces wind outward, UVs for every vertex, nothing below the base', () => {
    const m = gableRoofMesh({ cx: 5, cy: 20, cz: -3, headingRad: 0.7, sizeAlong: 10, sizeAcross: 8, rise: 2, color: [1, 1, 1], uvs: true })
    expect(windingAgrees(m)).toBe(true)
    expect(m.uvs!.length).toBe((m.positions.length / 3) * 2)
    let min = Infinity
    let max = -Infinity
    for (let i = 1; i < m.positions.length; i += 3) {
      min = Math.min(min, m.positions[i])
      max = Math.max(max, m.positions[i])
    }
    expect(min).toBeCloseTo(20)
    expect(max).toBeCloseTo(22)
  })

  it('cone: faces wind outward and the apex is on top', () => {
    const m = coneMesh({ cx: 0, cy: 0, cz: 0, radius: 1, height: 3, sides: 6, color: [1, 1, 1] })
    expect(windingAgrees(m)).toBe(true)
    expect(Math.max(...Array.from(m.positions).filter((_, i) => i % 3 === 1))).toBeCloseTo(3)
  })

  it('tube: winds outward, radial normals of length 1, ends where asked', () => {
    const m = tubeMesh([0, 0, 0], [0, 0, -2], 0.1, 6, [1, 0, 0])
    expect(windingAgrees(m)).toBe(true)
    for (let i = 0; i < m.normals.length; i += 3) expect(Math.hypot(m.normals[i], m.normals[i + 1], m.normals[i + 2])).toBeCloseTo(1)
    const zs = new Set(Array.from(m.positions).filter((_, i) => i % 3 === 2).map((z) => z.toFixed(3)))
    expect([...zs].toSorted()).toEqual(['-2.000', '0.000'])
  })
})
