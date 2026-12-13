import { Mesh } from 'three'
import { describe, expect, it } from 'vitest'
import { demoRoutePoints } from '../../../route/demo'
import { buildRoute } from '../../../route/profile'
import { clampLateral, sectionDistances } from '../../meshArrays'
import { buildRoadPath, roadAt, roadSourceFromRoute } from '../../roadPath'
import { waterfront } from '../../waterfront'
import { createDisposalLedger } from '../../disposalLedger.test-util'
import { buildChunkObject, disposeChunkObject, layoutToLayers, QUAY_DROP_M, quayWallMesh } from './chunkObject'
import { BLANK_FACADE_UV, FACADE_PX, WINDOW_CELL_M, WINDOW_RECT_PX } from './textures'
import { ModernMaterials } from './materials'
import { createTextures } from './textures'
import { recordingCanvas } from './testing'

const path = buildRoadPath(roadSourceFromRoute(buildRoute('d', demoRoutePoints())))
const layout = waterfront.buildLayout(path, 1, 5)

describe('quay wall and roofs', () => {
  const promenade = layout.strips.find((s) => s.kind === 'promenade')!
  const edge = Math.max(Math.abs(promenade.innerM), Math.abs(promenade.outerM))

  it('the wall runs along the promenade water edge from the promenade down to the water, facing the water', () => {
    const wall = quayWallMesh(path, layout)
    const side = layout.waterSide
    const sections = sectionDistances(layout.fromM, layout.toM, 10)
    expect(wall.positions.length / 3).toBe(sections.length * 2)
    sections.forEach((d, k) => {
      const n = roadAt(path, d)
      const across = [Math.cos(n.headingRad), Math.sin(n.headingRad)]
      for (const [end, dy] of [[0, promenade.dyM], [1, promenade.dyM - QUAY_DROP_M]] as const) {
        const i = (k * 2 + end) * 3
        const lateral = (wall.positions[i] - n.x) * across[0] + (wall.positions[i + 2] - n.z) * across[1]
        expect(lateral).toBeCloseTo(clampLateral(side * edge, n.curvature), 4)
        expect(wall.positions[i + 1] - n.y).toBeCloseTo(dy, 5)
        // the normal is horizontal, unit length and points at the water
        expect(wall.normals[i + 1]).toBe(0)
        expect(wall.normals[i] * across[0] + wall.normals[i + 2] * across[1]).toBeCloseTo(side, 5)
      }
    })
    for (let t = 0; t < wall.indices.length; t += 3) {
      const [i0, i1, i2] = [wall.indices[t] * 3, wall.indices[t + 1] * 3, wall.indices[t + 2] * 3]
      const p = wall.positions
      const a = [p[i1] - p[i0], p[i1 + 1] - p[i0 + 1], p[i1 + 2] - p[i0 + 2]]
      const b = [p[i2] - p[i0], p[i2 + 1] - p[i0 + 1], p[i2 + 2] - p[i0 + 2]]
      const nrm = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
      expect(nrm[0] * wall.normals[i0] + nrm[1] * wall.normals[i0 + 1] + nrm[2] * wall.normals[i0 + 2]).toBeGreaterThan(0)
    }
  })

  it('the wall faces the water on both sides of the road', () => {
    const other = { ...layout, waterSide: -layout.waterSide as 1 | -1, strips: layout.strips.map((s) => ({ ...s, innerM: -s.outerM, outerM: -s.innerM })) }
    const wall = quayWallMesh(path, other)
    for (let t = 0; t < wall.indices.length; t += 3) {
      const [i0, i1, i2] = [wall.indices[t] * 3, wall.indices[t + 1] * 3, wall.indices[t + 2] * 3]
      const p = wall.positions
      const a = [p[i1] - p[i0], p[i1 + 1] - p[i0 + 1], p[i1 + 2] - p[i0 + 2]]
      const b = [p[i2] - p[i0], p[i2 + 1] - p[i0 + 1], p[i2 + 2] - p[i0 + 2]]
      const nrm = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
      expect(nrm[0] * wall.normals[i0] + nrm[1] * wall.normals[i0 + 1] + nrm[2] * wall.normals[i0 + 2]).toBeGreaterThan(0)
    }
  })

  it('is merged into the promenade mesh, the water is drawn at the wall foot, and the cap stays at 12 meshes', () => {
    const textures = createTextures(1, recordingCanvas())
    const materials = new ModernMaterials(textures)
    const group = buildChunkObject(path, layout, materials, 5)
    let meshes = 0
    group.traverse((o) => o instanceof Mesh && meshes++)
    expect(meshes).toBeLessThanOrEqual(12)
    expect(group.children.filter((c) => c.name === 'promenade')).toHaveLength(1)
    const layers = layoutToLayers(path, layout, 5)
    const prom = layers.find((l) => l.key === 'promenade')!.mesh
    const stripVerts = sectionDistances(layout.fromM, layout.toM, 10).length * 2
    expect(prom.positions.length / 3).toBe(stripVerts + quayWallMesh(path, layout).positions.length / 3)
    expect(prom.uvs!.length / 2).toBe(prom.positions.length / 3)
    const water = layers.find((l) => l.key === 'water')!.mesh
    const n = roadAt(path, layout.fromM)
    expect(water.positions[1] - n.y).toBeCloseTo(promenade.dyM - QUAY_DROP_M, 4)
    materials.dispose()
    textures.dispose()
  })

  it('roofs sample blank wall: the main boxes\' top faces and every roof part carry the blank UV', () => {
    const [tu, tv] = [BLANK_FACADE_UV[0] / WINDOW_CELL_M.u, BLANK_FACADE_UV[1] / WINDOW_CELL_M.v] // texture space, after the repeat
    const px = tu * FACADE_PX
    const py = (1 - tv) * FACADE_PX // canvas y runs down
    const r = WINDOW_RECT_PX
    expect(px < r.x || px > r.x + r.w || py < r.y || py > r.y + r.h).toBe(true)
    const m = layoutToLayers(path, layout, 5).find((l) => l.key === 'buildings')!.mesh
    let tops = 0
    for (let i = 0; i < m.positions.length / 3; i++) {
      if (m.normals[i * 3 + 1] < 0.5) continue // not an upward face
      tops++
      expect(m.uvs![i * 2]).toBeCloseTo(BLANK_FACADE_UV[0], 6)
      expect(m.uvs![i * 2 + 1]).toBeCloseTo(BLANK_FACADE_UV[1], 6)
    }
    expect(tops).toBeGreaterThan(0)
  })
})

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
