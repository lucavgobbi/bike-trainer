import { Mesh, type MeshLambertMaterial } from 'three'
import { describe, expect, it } from 'vitest'
import { EMPTY_MESH, type MeshArrays } from '../../meshArrays'
import { buildChunkObject, disposeChunkObject } from './chunkObject'
import { createDisposalLedger } from '../../disposalLedger.test-util'
import type { MaterialSpec } from './chunkMeshes'
import { WorldMaterials } from './materials'

const tri: MeshArrays = {
  positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 0, 1]),
  normals: new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0]),
  indices: new Uint32Array([0, 1, 2]),
}
const specs: Record<string, MaterialSpec> = {
  a: { color: 0xffffff, vertexColors: true },
  b: { color: 0x123456, polygonOffset: { factor: -1, units: -1 } },
}

describe('WorldMaterials', () => {
  it('copies the specs', () => {
    const m = new WorldMaterials(specs)
    const a = m.get('a') as MeshLambertMaterial
    expect(a.color.getHex()).toBe(0xffffff)
    expect(a.vertexColors).toBe(true)
    expect(a.polygonOffset).toBe(false)
    const b = m.get('b') as MeshLambertMaterial
    expect(b.polygonOffset).toBe(true)
    expect(b.polygonOffsetFactor).toBe(-1)
    expect(b.polygonOffsetUnits).toBe(-1)
    expect(() => m.get('unknown')).toThrow('Unknown material')
    m.dispose()
  })

  it('disposes each material once, however often it is asked', () => {
    const m = new WorldMaterials(specs)
    const ledger = createDisposalLedger()
    const g = buildChunkObject([{ key: 'a', mesh: tri }, { key: 'b', mesh: tri }], m)
    ledger.observe(g)
    m.dispose()
    m.dispose()
    expect(ledger.materialDisposeEvents()).toBe(ledger.materialsSeen)
  })
})

describe('buildChunkObject', () => {
  it('skips empty layers and shares materials', () => {
    const m = new WorldMaterials(specs)
    const g = buildChunkObject([{ key: 'a', mesh: EMPTY_MESH }, { key: 'b', mesh: tri }], m)
    expect(g.children).toHaveLength(1)
    const mesh = g.children[0] as Mesh
    expect(mesh.name).toBe('b')
    expect(mesh.material).toBe(m.get('b'))
    mesh.geometry.dispose()
    m.dispose()
  })

  it('disposeChunkObject frees geometry and leaves the shared materials', () => {
    const m = new WorldMaterials(specs)
    const ledger = createDisposalLedger()
    const g = buildChunkObject([{ key: 'a', mesh: tri }, { key: 'b', mesh: tri }], m)
    ledger.observe(g)
    disposeChunkObject(g)
    expect(ledger.geometryDisposeEvents()).toBe(2)
    expect(ledger.materialDisposeEvents()).toBe(0)
    m.dispose()
  })
})
