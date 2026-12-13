import { chunkRange } from './chunks'
import { boxMesh, buildDashes, buildStrip, mergeMeshes, EMPTY_MESH, ROAD_HALF_WIDTH_M, type MeshArrays } from './meshArrays'
import { mixSeed, mulberry32 } from './rng'
import { roadAt, type RoadPath } from './roadPath'
import type { ChunkLayer, Theme } from './theme'

export const WATERFRONT_PALETTE = {
  sky: 0x9fd0f0,
  water: 0x3d8fb5,
  ground: 0x6f8f5e,
  road: 0x3a3f45,
  markings: 0xf2f2f2,
  buildings: [0xd9d2c5, 0xc9b8a6, 0xb5c4cf, 0xe3c9a8, 0x9fb0a0, 0xcfd6dc],
}

const FAR_M = 400
const PROMENADE_END_M = 10
const WATER_DY_M = -2
const GROUND_DY_M = -0.05
const FOUNDATION_M = 3

/** sRGB → linear, as Three.js ColorManagement does, so vertex colours match material colours. */
export function hexToLinearRgb(hex: number): [number, number, number] {
  const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
  return [lin(((hex >> 16) & 255) / 255), lin(((hex >> 8) & 255) / 255), lin((hex & 255) / 255)]
}

/** +1 = water on the right of the direction of travel; the buildings take the other side. */
export function waterSide(seed: number): 1 | -1 {
  return seed & 1 ? 1 : -1
}

export interface BuildingPlacement {
  distanceM: number
  lengthM: number
  depthM: number
  heightM: number
  setbackM: number
  colorIndex: number
  side: 1 | -1
}

/** The draw order of rng() is part of the contract: it keeps results independent of build order. */
export function placeBuildings(path: RoadPath, chunkIndex: number, seed: number): BuildingPlacement[] {
  const { from, to } = chunkRange(chunkIndex, path.lengthM)
  const rng = mulberry32(mixSeed(seed, chunkIndex))
  const land = -waterSide(seed) as 1 | -1
  const out: BuildingPlacement[] = []
  let d = from + 2 + rng() * 14
  for (;;) {
    const lengthM = 8 + rng() * 10
    const depthM = 8 + rng() * 8
    const heightM = 6 + rng() * 24
    const setbackM = 10 + rng() * 4
    const colorIndex = Math.floor(rng() * 6)
    const extra = rng() * 12
    if (d + lengthM > to - 2) break
    // inside of a bend the building would reach the centre of curvature: skip it (not re-drawn)
    const kappa = roadAt(path, d + lengthM / 2).curvature
    const onInside = Math.sign(kappa) === land && Math.abs(kappa) * (setbackM + depthM) > 0.8
    if (!onInside) out.push({ distanceM: d, lengthM, depthM, heightM, setbackM, colorIndex, side: land })
    d += lengthM + 4 + extra
  }
  return out
}

function sideStrip(path: RoadPath, from: number, to: number, a: number, b: number, side: 1 | -1, dyM: number): MeshArrays {
  const [lo, hi] = [a * side, b * side].sort((p, q) => p - q)
  return buildStrip(path, from, to, { innerM: lo, outerM: hi, dyM })
}

function buildingsMesh(path: RoadPath, placements: BuildingPlacement[]): MeshArrays {
  return mergeMeshes(
    placements.map((p) => {
      const node = roadAt(path, p.distanceM + p.lengthM / 2)
      const lateral = p.side * (p.setbackM + p.depthM / 2)
      const baseY = node.y - FOUNDATION_M
      const topY = node.y + p.heightM
      return boxMesh({
        cx: node.x + Math.cos(node.headingRad) * lateral,
        cy: (baseY + topY) / 2,
        cz: node.z + Math.sin(node.headingRad) * lateral,
        sizeAlong: p.lengthM,
        sizeUp: topY - baseY,
        sizeAcross: p.depthM,
        headingRad: node.headingRad,
        color: hexToLinearRgb(WATERFRONT_PALETTE.buildings[p.colorIndex]),
      })
    }),
  )
}

export const waterfront: Theme = {
  id: 'waterfront',
  skyColor: WATERFRONT_PALETTE.sky,
  fogColor: WATERFRONT_PALETTE.sky,
  fogNear: 120,
  fogFar: 520,
  materials: {
    road: { color: WATERFRONT_PALETTE.road },
    ground: { color: WATERFRONT_PALETTE.ground, polygonOffset: { factor: 1, units: 1 } },
    water: { color: WATERFRONT_PALETTE.water },
    // vertex colours are already linear and Lambert multiplies them by material.color: keep it white
    buildings: { color: 0xffffff, vertexColors: true },
    markings: { color: WATERFRONT_PALETTE.markings, polygonOffset: { factor: -1, units: -1 } },
  },
  buildChunk(path, chunkIndex, seed): ChunkLayer[] {
    const { from, to } = chunkRange(chunkIndex, path.lengthM)
    const water = waterSide(seed)
    const land = -water as 1 | -1
    const road = buildStrip(path, from, to, { innerM: -ROAD_HALF_WIDTH_M, outerM: ROAD_HALF_WIDTH_M, dyM: 0 })
    const ground = mergeMeshes([
      sideStrip(path, from, to, ROAD_HALF_WIDTH_M, FAR_M, land, GROUND_DY_M),
      sideStrip(path, from, to, ROAD_HALF_WIDTH_M, PROMENADE_END_M, water, GROUND_DY_M),
    ])
    const waterMesh = sideStrip(path, from, to, PROMENADE_END_M, FAR_M, water, WATER_DY_M)
    const placements = placeBuildings(path, chunkIndex, seed)
    const buildings = placements.length ? buildingsMesh(path, placements) : EMPTY_MESH
    return [
      { key: 'road', mesh: road },
      { key: 'ground', mesh: ground },
      { key: 'water', mesh: waterMesh },
      { key: 'buildings', mesh: buildings },
      { key: 'markings', mesh: buildDashes(path, from, to) },
    ]
  },
}
