import { BoxGeometry, BufferGeometry, Mesh, MeshBasicMaterial, BackSide } from 'three'
import { describe, expect, it } from 'vitest'
import { boxMesh } from '../../meshArrays'
import { addOutline, createOutlineMaterial, outlineNormals } from './outline'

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
