import { BoxGeometry, BufferGeometry, Mesh, MeshBasicMaterial, BackSide } from 'three'
import { describe, expect, it } from 'vitest'
import { boxMesh, mergeMeshes } from '../../meshArrays'
import { addOutline, createOutlineMaterial, outlineNormals } from './outline'

describe('outline welding', () => {
  const boxA = () => boxMesh({ cx: 0, cy: 0.5, cz: 0, sizeAlong: 2, sizeUp: 1, sizeAcross: 2, headingRad: 0, color: [1, 1, 1] })
  // box B stands on box A and shares A's top corner (1, 1, 1) with its own bottom corner
  const boxB = () => boxMesh({ cx: 0.5, cy: 1.25, cz: 0.5, sizeAlong: 1, sizeUp: 0.5, sizeAcross: 1, headingRad: 0, color: [1, 1, 1] })
  const both = () => mergeMeshes([boxA(), boxB()], { primitives: true })

  it('merging with primitives gives every part its own ids, also when nested', () => {
    const m = both()
    expect(new Set(m.primitives).size).toBe(2)
    expect(new Set(mergeMeshes([m, both()], { primitives: true }).primitives).size).toBe(4)
  })

  it('welds only inside one primitive: a box on a roof leaves the roof outline alone', () => {
    const m = both()
    const withIds = outlineNormals(m.positions, m.normals, m.primitives)
    const a = boxA()
    const alone = outlineNormals(a.positions, a.normals)
    for (let i = 0; i < 24 * 3; i++) expect(withIds[i]).toBeCloseTo(alone[i], 6)
    for (let i = 0; i < m.positions.length / 3; i++) {
      const dot = withIds[i * 3] * m.normals[i * 3] + withIds[i * 3 + 1] * m.normals[i * 3 + 1] + withIds[i * 3 + 2] * m.normals[i * 3 + 2]
      expect(dot).toBeCloseTo(1, 5) // every face still moves out by the full thickness
    }
  })

  it('without ids, the shared corner would be welded across the two boxes (the bug this avoids)', () => {
    const m = both()
    const a = boxA()
    const alone = outlineNormals(a.positions, a.normals)
    const welded = outlineNormals(m.positions, m.normals)
    let moved = 0
    for (let i = 0; i < 24 * 3; i++) if (Math.abs(welded[i] - alone[i]) > 1e-3) moved++
    expect(moved).toBeGreaterThan(0)
  })

  it('keeps distinct positions apart even if their quantised hashes could meet', () => {
    const positions = [0, 0, 0, 0.001, 0, 0, 5000, 0, 0, 0, 0, 0.001]
    const normals = [0, 1, 0, 0, 1, 0, 1, 0, 0, 0, 0, 1]
    const out = outlineNormals(positions, normals)
    expect(Array.from(out.slice(6, 9))).toEqual([1, 0, 0])
    expect(Array.from(out.slice(9, 12))).toEqual([0, 0, 1])
  })
})

describe('outline', () => {
  it('material draws back faces only, with the thickness and colour given', () => {
    const m = createOutlineMaterial(0x102030, 0.12)
    expect(m.side).toBe(BackSide)
    expect(m.uniforms.thickness.value).toBe(0.12)
    expect(m.uniforms.outlineColor.value.getHex()).toBe(0x102030)
    expect(m.fog).toBe(true)
    m.dispose()
  })

  it('moves every box face out by the full thickness at its corners (mitre)', () => {
    const box = boxMesh({ cx: 0, cy: 0, cz: 0, sizeAlong: 2, sizeUp: 4, sizeAcross: 2, headingRad: 0, color: [1, 1, 1] })
    const push = outlineNormals(box.positions, box.normals)
    for (let i = 0; i < box.positions.length / 3; i++) {
      const dot = push[i * 3] * box.normals[i * 3] + push[i * 3 + 1] * box.normals[i * 3 + 1] + push[i * 3 + 2] * box.normals[i * 3 + 2]
      expect(dot).toBeCloseTo(1, 5)
    }
    // corner vertices of different faces get the same push vector
    const seen = new Map<string, string>()
    for (let i = 0; i < box.positions.length / 3; i++) {
      const key = [0, 1, 2].map((k) => box.positions[i * 3 + k].toFixed(3)).join()
      const val = [0, 1, 2].map((k) => push[i * 3 + k].toFixed(3)).join()
      expect(seen.get(key) ?? val).toBe(val)
      seen.set(key, val)
    }
  })

  it('addOutline shares the geometry, adds the push attribute once and casts no shadow', () => {
    const geometry = new BoxGeometry(1, 1, 1)
    const mesh = new Mesh(geometry, new MeshBasicMaterial())
    const material = createOutlineMaterial(0, 0.1)
    const a = addOutline(mesh, material)
    const attr = geometry.getAttribute('outlineNormal')
    addOutline(mesh, material)
    expect(geometry.getAttribute('outlineNormal')).toBe(attr)
    expect(a.geometry).toBe(geometry)
    expect(a.parent).toBe(mesh)
    expect(a.castShadow).toBe(false)
    expect(a.material).toBe(material)
    expect(geometry instanceof BufferGeometry).toBe(true)
  })
})
