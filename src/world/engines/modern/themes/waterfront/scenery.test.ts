import { Mesh } from 'three'
import { describe, expect, it } from 'vitest'
import { demoRoutePoints } from '../../../../../route/demo'
import { buildRoute } from '../../../../../route/profile'
import { CAMERA_BACK_M, MAX_YAW_LAG_RAD } from '../../../../chaseCamera'
import { clampLateral, sectionDistances } from '../../../../meshArrays'
import { buildRoadPath, roadAt, roadSourceFromRoute } from '../../../../roadPath'
import { waterfront } from '.'
import { createDisposalLedger } from '../../../../disposalLedger.test-util'
import { buildChunkObject, disposeChunkObject } from '../../chunkObject'
import { layoutToLayers, quayWallMesh, waterRevealM } from './scenery'
import { BLANK_FACADE_UV } from '../../textures'
import { ModernMaterials } from '../../materials'
import { createTextures } from '../../textures'
import { recordingCanvas } from '../../testing'

const path = buildRoadPath(roadSourceFromRoute(buildRoute('d', demoRoutePoints())))
const layout = waterfront.buildLayout(path, 1, 5)

describe('quay wall and roofs', () => {
  const promenade = layout.strips.find((s) => s.kind === 'promenade')!
  const edge = Math.max(Math.abs(promenade.innerM), Math.abs(promenade.outerM))
  const waterStrip = layout.strips.find((s) => s.kind === 'water')!

  it('the wall runs along the promenade water edge from the promenade down to the water, facing the water', () => {
    const wall = quayWallMesh(path, layout)
    const side = layout.waterSide
    const sections = sectionDistances(layout.fromM, layout.toM, 10)
    expect(wall.positions.length / 3).toBe(sections.length * 2)
    sections.forEach((d, k) => {
      const n = roadAt(path, d)
      const across = [Math.cos(n.headingRad), Math.sin(n.headingRad)]
      for (const [end, dy] of [[0, promenade.dyM], [1, waterStrip.dyM]] as const) {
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

  it('is merged into the promenade mesh, the water keeps the layout level, and the cap stays at 16 meshes', () => {
    const textures = createTextures(1, recordingCanvas())
    const materials = new ModernMaterials(textures, waterfront)
    const group = buildChunkObject(layoutToLayers(path, layout, 5), materials)
    let meshes = 0
    group.traverse((o) => o instanceof Mesh && meshes++)
    expect(meshes).toBeLessThanOrEqual(16)
    expect(group.children.filter((c) => c.name === 'promenade')).toHaveLength(1)
    const layers = layoutToLayers(path, layout, 5)
    const prom = layers.find((l) => l.key === 'promenade')!.mesh
    const stripVerts = sectionDistances(layout.fromM, layout.toM, 10).length * 2
    expect(prom.positions.length / 3).toBe(stripVerts + quayWallMesh(path, layout).positions.length / 3)
    expect(prom.uvs!.length / 2).toBe(prom.positions.length / 3)
    const water = layers.find((l) => l.key === 'water')!.mesh
    const n = roadAt(path, layout.fromM)
    expect(water.positions[1] - n.y).toBeCloseTo(waterStrip.dyM, 5) // the theme's own water level, not ours
    materials.dispose()
    textures.dispose()
  })

  it('draws the water at the layout level and the wall reaches down to it', () => {
    expect(waterStrip.dyM).toBe(-2)
    const wall = quayWallMesh(path, layout)
    const n0 = roadAt(path, layout.fromM)
    expect(wall.positions[1] - n0.y).toBeCloseTo(promenade.dyM, 5)
    expect(wall.positions[4] - n0.y).toBeCloseTo(-2, 5)
    const deeper = { ...layout, strips: layout.strips.map((s) => (s.kind === 'water' ? { ...s, dyM: -3.5 } : s)) }
    const water = layoutToLayers(path, deeper, 5).find((l) => l.key === 'water')!.mesh
    expect(water.positions[1] - n0.y).toBeCloseTo(-3.5, 5)
    expect(quayWallMesh(path, deeper).positions[4] - n0.y).toBeCloseTo(-3.5, 5)
  })

  describe('foam starts where the promenade edge stops hiding the water from the chase camera', () => {
    // the camera: CAMERA_HEIGHT_M above the road, up to CAMERA_BACK_M * sin(MAX_YAW_LAG_RAD) off the centre line
    const visibleFrom = (cameraLateral: number, waterDy: number) => {
      // ray from the camera over the promenade edge (at height promenade.dyM); where does it reach the water?
      const hc = 2.2 - promenade.dyM
      const drop = promenade.dyM - waterDy
      return cameraLateral + ((edge - cameraLateral) * (hc + drop)) / hc // lateral of the first water the camera can see
    }

    it('lies beyond the occlusion distance for every camera position, and is derived rather than fixed', () => {
      const start = waterRevealM(edge, promenade.dyM, waterStrip.dyM)
      const off = CAMERA_BACK_M * Math.sin(MAX_YAW_LAG_RAD)
      for (const c of [-off, -2, 0, 2, off]) expect(edge + start).toBeGreaterThanOrEqual(visibleFrom(c, waterStrip.dyM) - 1e-9)
      expect(start).toBeGreaterThan(8) // not hard-coded to something that is hidden
      expect(start).toBeLessThan(40)
      // deeper water hides more; a flush water level hides nothing
      expect(waterRevealM(edge, promenade.dyM, -4)).toBeGreaterThan(start)
      expect(waterRevealM(edge, promenade.dyM, promenade.dyM)).toBe(0)
      expect(waterRevealM(edge + 5, promenade.dyM, waterStrip.dyM)).toBeGreaterThan(start)
    })

    it('the water UVs put v = 0 at that point: negative while hidden, rising beyond', () => {
      const start = waterRevealM(edge, promenade.dyM, waterStrip.dyM)
      const water = layoutToLayers(path, layout, 5).find((l) => l.key === 'water')!.mesh
      const vs = Array.from({ length: water.positions.length / 3 }, (_, i) => water.uvs![i * 2 + 1])
      expect(Math.min(...vs) * 10).toBeCloseTo(-start, 4)
      const far = Math.max(Math.abs(waterStrip.innerM), Math.abs(waterStrip.outerM))
      expect(Math.max(...vs) * 10).toBeCloseTo(far - edge - start, 3)
    })
  })

  it('roofs sample blank wall: the main boxes\' top faces and every roof part carry the blank UV', () => {
    expect(BLANK_FACADE_UV[1]).toBeLessThan(0) // the facade shader reads a negative height as plain wall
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
      'road', 'ground', 'promenade', 'water', 'buildings', 'markings', 'kerbs', 'lamps', 'trees', 'railing', 'furniture', 'rocks', 'boats',
    ])
    for (const l of layers.filter((x) => ['road', 'ground', 'promenade', 'water', 'buildings'].includes(x.key))) {
      expect(l.mesh.uvs, l.key).toBeDefined()
      expect(l.mesh.uvs!.length / 2).toBe(l.mesh.positions.length / 3)
    }
    expect(layers.find((l) => l.key === 'buildings')!.mesh.colors).toBeDefined()
    expect(layers.find((l) => l.key === 'markings')!.mesh.uvs).toBeDefined() // worn paint
    expect(layers.find((l) => l.key === 'buildings')!.mesh.facade).toBeDefined()
  })

  it('builds one named mesh per non-empty layer with uv attributes and shadow flags', () => {
    const textures = createTextures(1, recordingCanvas())
    const materials = new ModernMaterials(textures, waterfront)
    const group = buildChunkObject(layoutToLayers(path, layout), materials)
    const meshes = group.children.filter((c): c is Mesh => c instanceof Mesh)
    expect(meshes.map((m) => m.name)).toEqual([
      'road', 'ground', 'promenade', 'water', 'buildings', 'markings', 'kerbs', 'lamps', 'trees', 'railing', 'furniture', 'rocks', 'boats',
    ])
    expect(meshes.filter((m) => ['road', 'ground', 'promenade', 'water', 'buildings'].includes(m.name)).every((m) => m.geometry.getAttribute('uv'))).toBe(true)
    expect(meshes.find((m) => m.name === 'markings')!.geometry.getAttribute('uv')).toBeDefined()
    expect(meshes.find((m) => m.name === 'buildings')!.geometry.getAttribute('aFacade')).toBeDefined()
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

  it('the boats layer casts shadows with a depth material that carries the bob, and only the boats do', () => {
    const textures = createTextures(1, recordingCanvas())
    const materials = new ModernMaterials(textures, waterfront)
    const group = buildChunkObject(layoutToLayers(path, layout), materials)
    const meshes = group.children.filter((c): c is Mesh => c instanceof Mesh)
    const boats = meshes.find((m) => m.name === 'boats')!
    expect(boats.castShadow).toBe(true)
    expect(boats.customDepthMaterial).toBe(materials.get('boatsDepth'))
    for (const m of meshes.filter((x) => x.name !== 'boats')) expect(m.customDepthMaterial, m.name).toBeUndefined()
    // the depth shader gets the same bob and the same clock as the boats' own material
    const shader = { uniforms: {} as Record<string, { value: unknown }>, vertexShader: '#include <common>\n#include <begin_vertex>' }
    const compile = (m: unknown) => (m as { onBeforeCompile: (s: typeof shader) => void }).onBeforeCompile(shader)
    compile(materials.get('boatsDepth'))
    expect(shader.vertexShader).toContain('attribute vec2 aBob')
    expect(shader.vertexShader).toContain('transformed.y += sin(timeS')
    const own = { uniforms: {} as Record<string, { value: unknown }>, vertexShader: shader.vertexShader }
    ;(materials.get('boats') as unknown as { onBeforeCompile: (s: typeof own) => void }).onBeforeCompile(own)
    expect(shader.uniforms.timeS).toBe(own.uniforms.timeS)
    // program cache keys keep three's own key
    for (const key of ['boats', 'boatsDepth']) {
      const mat = materials.get(key)
      expect(mat.customProgramCacheKey()).toContain(mat.onBeforeCompile.toString())
    }
    materials.dispose()
    textures.dispose()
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
    const materials = new ModernMaterials(textures, waterfront)
    const group = buildChunkObject(layoutToLayers(path, layout), materials)
    const ledger = createDisposalLedger()
    ledger.observe(group)
    disposeChunkObject(group)
    expect(ledger.undisposedGeometries()).toBe(0)
    expect(ledger.materialDisposeEvents()).toBe(0)
    materials.dispose()
    textures.dispose()
  })
})

describe('waterfront structure (recorded before the theme moved under the engine)', () => {
  const counts = (index: number) => layoutToLayers(path, waterfront.buildLayout(path, index, 5), 5).map((l) => [l.key, l.mesh.positions.length / 3, l.mesh.indices.length])
  it.each([
    [0, [['road', 42, 120], ['ground', 42, 120], ['promenade', 84, 240], ['water', 42, 120], ['buildings', 792, 1188], ['markings', 116, 174], ['kerbs', 960, 1440], ['lamps', 336, 504], ['trees', 1812, 2328], ['railing', 2168, 4056], ['furniture', 886, 1398], ['rocks', 1008, 1008], ['boats', 558, 684]]],
    [1, [['road', 42, 120], ['ground', 42, 120], ['promenade', 84, 240], ['water', 42, 120], ['buildings', 844, 1260], ['markings', 88, 132], ['kerbs', 960, 1440], ['lamps', 336, 504], ['trees', 1278, 1434], ['railing', 2168, 4056], ['furniture', 1194, 2130], ['rocks', 1080, 1080], ['boats', 832, 1038]]],
    [2, [['road', 42, 120], ['ground', 42, 120], ['promenade', 84, 240], ['water', 42, 120], ['buildings', 680, 1008], ['markings', 112, 168], ['kerbs', 960, 1440], ['lamps', 288, 432], ['trees', 1650, 2022], ['railing', 2168, 4056], ['furniture', 776, 1176], ['rocks', 720, 720], ['boats', 608, 756]]],
  ])('chunk %i has the same layers, vertex and index counts as before', (index, expected) => {
    expect(counts(index)).toEqual(expected)
  })
  it('the theme names its layers\' materials, outlines and shadows', () => {
    const byKey = Object.fromEntries(layoutToLayers(path, layout, 5).map((l) => [l.key, l]))
    expect(byKey.kerbs).toMatchObject({ material: 'props', outline: 'outlineKerb', castShadow: false, receiveShadow: true })
    expect(byKey.buildings).toMatchObject({ material: 'buildings', outline: 'outlineBuilding', castShadow: true })
    expect(byKey.water).toMatchObject({ material: 'water', castShadow: false, receiveShadow: false })
    expect(byKey.boats).toMatchObject({ material: 'boats', vertexAttribute: 'aBob' })
  })
})
