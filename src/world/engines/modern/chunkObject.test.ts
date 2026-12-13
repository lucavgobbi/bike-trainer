import { Mesh } from 'three'
import { describe, expect, it } from 'vitest'
import { demoRoutePoints } from '../../../route/demo'
import { buildRoute } from '../../../route/profile'
import { buildRoadPath, roadSourceFromRoute } from '../../roadPath'
import { waterfront } from '../../waterfront'
import { createDisposalLedger } from '../../disposalLedger.test-util'
import { buildChunkObject, disposeChunkObject, layoutToLayers } from './chunkObject'
import { ModernMaterials } from './materials'
import { createTextures } from './textures'
import { recordingCanvas } from './testing'

const path = buildRoadPath(roadSourceFromRoute(buildRoute('d', demoRoutePoints())))
const layout = waterfront.buildLayout(path, 1, 5)

describe('modern chunk objects', () => {
  it('layers: strips by kind, buildings with colours and UVs, plain dashes', () => {
    const layers = layoutToLayers(path, layout)
    expect(layers.map((l) => l.key)).toEqual([
      'road', 'ground', 'promenade', 'water', 'buildings', 'markings', 'kerbs', 'lamps', 'trees', 'railing',
    ])
    for (const l of layers.filter((x) => ['road', 'ground', 'promenade', 'water', 'buildings'].includes(x.key))) {
      expect(l.mesh.uvs, l.key).toBeDefined()
      expect(l.mesh.uvs!.length / 2).toBe(l.mesh.positions.length / 3)
    }
    expect(layers.find((l) => l.key === 'buildings')!.mesh.colors).toBeDefined()
    expect(layers.find((l) => l.key === 'markings')!.mesh.uvs).toBeUndefined()
  })

  it('builds one named mesh per non-empty layer with uv attributes and shadow flags', () => {
    const textures = createTextures(1, recordingCanvas())
    const materials = new ModernMaterials(textures)
    const group = buildChunkObject(path, layout, materials)
    const meshes = group.children.filter((c): c is Mesh => c instanceof Mesh)
    expect(meshes.map((m) => m.name)).toEqual([
      'road', 'ground', 'promenade', 'water', 'buildings', 'markings', 'kerbs', 'lamps', 'trees', 'railing',
    ])
    expect(meshes.filter((m) => ['road', 'ground', 'promenade', 'water', 'buildings'].includes(m.name)).every((m) => m.geometry.getAttribute('uv'))).toBe(true)
    expect(meshes.find((m) => m.name === 'markings')!.geometry.getAttribute('uv')).toBeUndefined()
    const outlined = meshes.filter((m) => m.children.some((c) => c.name === 'outline')).map((m) => m.name)
    expect(outlined).toEqual(['buildings', 'kerbs'])
    for (const m of meshes) for (const o of m.children as Mesh[]) expect(o.geometry).toBe(m.geometry)
    const by = (n: string) => meshes.find((m) => m.name === n)!
    expect(by('road').receiveShadow).toBe(true)
    expect(by('road').castShadow).toBe(false)
    expect(by('buildings').castShadow).toBe(true)
    expect(by('buildings').receiveShadow).toBe(true)
    expect(by('lamps').castShadow).toBe(true)
    expect(by('water').receiveShadow).toBe(false)
    expect(by('buildings').children[0].castShadow).toBe(false)
    materials.dispose()
    textures.dispose()
  })

  it('water v is the distance from the shore: 0 at the strip edge, rising outward', () => {
    const water = layoutToLayers(path, layout, 5).find((l) => l.key === 'water')!.mesh
    const strip = layout.strips.find((s) => s.kind === 'water')!
    const edge = Math.min(Math.abs(strip.innerM), Math.abs(strip.outerM))
    const vs = Array.from({ length: water.positions.length / 3 }, (_, i) => water.uvs![i * 2 + 1])
    expect(Math.min(...vs)).toBeCloseTo(0, 5)
    expect(Math.max(...vs) * 10).toBeCloseTo(Math.max(Math.abs(strip.innerM), Math.abs(strip.outerM)) - edge, 3)
    expect(vs.every((v) => v >= -1e-6)).toBe(true)
  })

  it('facade v is measured from street level, not from the foundation', () => {
    const buildings = layoutToLayers(path, layout, 5).find((l) => l.key === 'buildings')!.mesh
    // the main boxes reach 3 m below the street; their v there is -3 and at street level it is 0
    let streetRows = 0
    let belowStreet = 0
    for (let i = 0; i < buildings.positions.length / 3; i++) {
      if (Math.abs(buildings.normals[i * 3 + 1]) > 0.5) continue
      const v = buildings.uvs![i * 2 + 1]
      if (Math.abs(v) < 1e-4) streetRows++
      if (v < -2.99) belowStreet++
    }
    expect(streetRows).toBeGreaterThan(0)
    expect(belowStreet).toBeGreaterThan(0)
  })

  it('disposeChunkObject frees every geometry and leaves the shared materials alone', () => {
    const textures = createTextures(1, recordingCanvas())
    const materials = new ModernMaterials(textures)
    const group = buildChunkObject(path, layout, materials)
    const ledger = createDisposalLedger()
    ledger.observe(group)
    disposeChunkObject(group)
    expect(ledger.undisposedGeometries()).toBe(0)
    expect(ledger.materialDisposeEvents()).toBe(0)
    materials.dispose()
    textures.dispose()
  })
})
