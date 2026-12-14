import { describe, expect, it } from 'vitest'
import { demoRoutePoints } from '../../../route/demo'
import { buildRoute } from '../../../route/profile'
import { chunkRange } from '../../chunks'
import { boxMesh, buildDashes, buildStrip, mergeMeshes, EMPTY_MESH, ROAD_HALF_WIDTH_M, triangleCount, type MeshArrays } from '../../meshArrays'
import { buildRoadPath, roadAt, roadSourceFromRoute, type RoadPath } from '../../roadPath'
import { routeSeed } from '../../rng'
import { placeBuildings, waterSide } from '../../themes/waterfrontLayout'
import { waterfront } from './themes/waterfront'
import { layoutToLayers, RETRO_MATERIALS, type ChunkLayer } from './chunkMeshes'
import { hexToLinearRgb } from './palette'

const range = (n: number) => Array.from({ length: n }, (_, i) => i)
const straight = (lengthM: number): RoadPath => {
  const n = Math.ceil(lengthM / 10)
  const spacing = lengthM / n
  return buildRoadPath({ lengthM, spacingM: spacing, points: range(n + 1).map((i) => ({ x: 0, y: 0, z: -spacing * i })) })
}

const OLD_BUILDING_COLORS = [0xd9d2c5, 0xc9b8a6, 0xb5c4cf, 0xe3c9a8, 0x9fb0a0, 0xcfd6dc]

/** Frozen copy of Waterfront's buildChunk as it was before layouts existed. */
function oldBuildChunk(path: RoadPath, chunkIndex: number, seed: number): ChunkLayer[] {
  const FAR_M = 400
  const sideStrip = (from: number, to: number, a: number, b: number, side: 1 | -1, dyM: number) => {
    const [lo, hi] = [a * side, b * side].toSorted((p, q) => p - q)
    return buildStrip(path, from, to, { innerM: lo, outerM: hi, dyM })
  }
  const { from, to } = chunkRange(chunkIndex, path.lengthM)
  const water = waterSide(seed)
  const land = -water as 1 | -1
  const road = buildStrip(path, from, to, { innerM: -ROAD_HALF_WIDTH_M, outerM: ROAD_HALF_WIDTH_M, dyM: 0 })
  const ground = mergeMeshes([
    sideStrip(from, to, ROAD_HALF_WIDTH_M, FAR_M, land, -0.05),
    sideStrip(from, to, ROAD_HALF_WIDTH_M, 10, water, -0.05),
  ])
  const waterMesh = sideStrip(from, to, 10, FAR_M, water, -2)
  const placements = placeBuildings(path, chunkIndex, seed)
  const buildings = placements.length
    ? mergeMeshes(
        placements.map((p) => {
          const node = roadAt(path, p.distanceM + p.lengthM / 2)
          const lateral = p.side * (p.setbackM + p.depthM / 2)
          const baseY = node.y - 3
          const topY = node.y + p.heightM
          return boxMesh({
            cx: node.x + Math.cos(node.headingRad) * lateral,
            cy: (baseY + topY) / 2,
            cz: node.z + Math.sin(node.headingRad) * lateral,
            sizeAlong: p.lengthM,
            sizeUp: topY - baseY,
            sizeAcross: p.depthM,
            headingRad: node.headingRad,
            color: hexToLinearRgb(OLD_BUILDING_COLORS[p.colorIndex]),
          })
        }),
      )
    : EMPTY_MESH
  return [
    { key: 'road', mesh: road },
    { key: 'ground', mesh: ground },
    { key: 'water', mesh: waterMesh },
    { key: 'buildings', mesh: buildings },
    { key: 'markings', mesh: buildDashes(path, from, to) },
  ]
}

const triNormalY = (m: MeshArrays) => {
  const p = m.positions
  const out: number[] = []
  for (let t = 0; t < m.indices.length; t += 3) {
    const [i0, i1, i2] = [m.indices[t] * 3, m.indices[t + 1] * 3, m.indices[t + 2] * 3]
    out.push((p[i1 + 2] - p[i0 + 2]) * (p[i2] - p[i0]) - (p[i1] - p[i0]) * (p[i2 + 2] - p[i0 + 2]))
  }
  return out
}

describe('layoutToLayers', () => {
  const demo = buildRoadPath(roadSourceFromRoute(buildRoute('d', demoRoutePoints())))
  const demoSeed = routeSeed(buildRoute('d', demoRoutePoints()))
  const cases: [string, RoadPath, number][] = [
    ['straight road', straight(4000), 12345],
    ['other water side', straight(4000), 12346],
    ['demo route', demo, demoSeed],
    ['short road', straight(100), 7],
  ]

  for (const [name, path, seed] of cases) {
    it(`layers match the pre-refactor buildChunk: ${name}`, () => {
      for (const index of [0, 1, 2, 3]) {
        const layout = waterfront.buildLayout(path, index, seed)
        expect(layoutToLayers(path, layout, waterfront)).toEqual(oldBuildChunk(path, index, seed))
      }
    })
  }

  it('builds the expected layers for chunk 0', () => {
    const path = straight(4000)
    const layers = layoutToLayers(path, waterfront.buildLayout(path, 0, 12345), waterfront)
    expect(layers.map((l) => l.key)).toEqual(['road', 'ground', 'water', 'buildings', 'markings'])
    const counts = Object.fromEntries(layers.map((l) => [l.key, l.mesh.positions.length / 3]))
    expect(counts).toEqual({ road: 42, ground: 84, water: 42, buildings: 216, markings: 92 })
    let tris = 0
    for (const { key, mesh } of layers) {
      tris += triangleCount(mesh)
      for (const v of mesh.positions) expect(Number.isFinite(v)).toBe(true)
      for (const i of mesh.indices) expect(i).toBeLessThan(mesh.positions.length / 3)
      const flatNormals = ['road', 'ground', 'water'].includes(key) ? triNormalY(mesh) : []
      for (const n of flatNormals) expect(n).not.toBe(0)
    }
    expect(tris).toBeLessThanOrEqual(2000)
    const water = layers[2].mesh.positions
    for (let i = 0; i < water.length; i += 3) {
      expect(water[i]).toBeGreaterThanOrEqual(10 - 1e-4)
      expect(water[i + 1]).toBeCloseTo(-2, 6)
    }
  })

  it('leaves out buildings and dashes the layout does not have', () => {
    const path = straight(4000)
    const layout = { ...waterfront.buildLayout(path, 0, 12345), buildings: [], dashes: false }
    const layers = layoutToLayers(path, layout, waterfront)
    expect(layers.find((l) => l.key === 'buildings')!.mesh.indices).toHaveLength(0)
    expect(layers.find((l) => l.key === 'markings')!.mesh.indices).toHaveLength(0)
  })
})

describe('RETRO_MATERIALS', () => {
  it('has one material spec per layer', () => {
    const m = RETRO_MATERIALS
    expect(Object.keys(m).toSorted()).toEqual(['buildings', 'ground', 'markings', 'road', 'water'])
    expect(m.buildings.color).toBe(0xffffff)
    expect(m.buildings.vertexColors).toBe(true)
    expect(m.ground.polygonOffset?.factor).not.toBe(0)
    expect(m.ground.polygonOffset?.units).not.toBe(0)
    expect(m.markings.polygonOffset?.factor).not.toBe(0)
    expect(m.markings.polygonOffset?.units).not.toBe(0)
    const path = straight(4000)
    for (const l of layoutToLayers(path, waterfront.buildLayout(path, 0, 1), waterfront)) expect(m[l.key]).toBeDefined()
  })
})

describe('hexToLinearRgb', () => {
  it('converts colours', () => {
    expect(hexToLinearRgb(0xffffff)).toEqual([1, 1, 1])
    expect(hexToLinearRgb(0xff0000)).toEqual([1, 0, 0])
    for (const c of hexToLinearRgb(0x808080)) expect(c).toBeCloseTo(0.2159, 4)
  })
})
