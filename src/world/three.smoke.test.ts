import { BoxGeometry, Mesh, MeshLambertMaterial, Scene } from 'three'
import { describe, expect, it } from 'vitest'
import { createDisposalLedger } from './disposalLedger.test-util'

describe('three in the test environment', () => {
  it('counts dispose events through the ledger', () => {
    const scene = new Scene()
    const mesh = new Mesh(new BoxGeometry(), new MeshLambertMaterial())
    scene.add(mesh)
    const ledger = createDisposalLedger()
    ledger.observe(scene)
    ledger.observe(scene)
    expect(ledger.geometriesSeen).toBe(1)
    expect(ledger.materialsSeen).toBe(1)
    expect(ledger.undisposedGeometries()).toBe(1)
    mesh.geometry.dispose()
    ;(mesh.material as MeshLambertMaterial).dispose()
    expect(ledger.geometriesDisposed()).toBe(1)
    expect(ledger.geometryDisposeEvents()).toBe(1)
    expect(ledger.materialsDisposed()).toBe(1)
    expect(ledger.materialDisposeEvents()).toBe(1)
    expect(ledger.undisposedGeometries()).toBe(0)
  })

  it('never sees a mesh removed before observe', () => {
    const scene = new Scene()
    const mesh = new Mesh(new BoxGeometry(), new MeshLambertMaterial())
    scene.add(mesh)
    scene.remove(mesh)
    const ledger = createDisposalLedger()
    ledger.observe(scene)
    expect(ledger.geometriesSeen).toBe(0)
  })
})
