import { chunkRange } from './chunks'
import type { BuildingPlacement, ChunkLayout, StripLayout } from './layout'
import { ROAD_HALF_WIDTH_M } from './meshArrays'
import { mixSeed, mulberry32 } from './rng'
import { roadAt, type RoadPath } from './roadPath'
import type { Theme } from './theme'

export const WATERFRONT_PALETTE = {
  sky: 0x9fd0f0,
  fog: 0x9fd0f0,
  water: 0x3d8fb5,
  ground: 0x6f8f5e,
  promenade: 0x6f8f5e,
  road: 0x3a3f45,
  markings: 0xf2f2f2,
  buildings: [0xd9d2c5, 0xc9b8a6, 0xb5c4cf, 0xe3c9a8, 0x9fb0a0, 0xcfd6dc],
}

const FAR_M = 400
export const PROMENADE_END_M = 10
const WATER_DY_M = -2
const GROUND_DY_M = -0.05

/** +1 = water on the right of the direction of travel; the buildings take the other side. */
export function waterSide(seed: number): 1 | -1 {
  return seed & 1 ? 1 : -1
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

function sideStrip(kind: StripLayout['kind'], a: number, b: number, side: 1 | -1, dyM: number): StripLayout {
  const [lo, hi] = [a * side, b * side].sort((p, q) => p - q)
  return { kind, innerM: lo, outerM: hi, dyM }
}

export const waterfront: Theme = {
  id: 'waterfront',
  palette: WATERFRONT_PALETTE,
  fogNear: 120,
  fogFar: 520,
  buildLayout(path, chunkIndex, seed): ChunkLayout {
    const { from, to } = chunkRange(chunkIndex, path.lengthM)
    const water = waterSide(seed)
    const land = -water as 1 | -1
    return {
      index: chunkIndex,
      fromM: from,
      toM: to,
      strips: [
        { kind: 'road', innerM: -ROAD_HALF_WIDTH_M, outerM: ROAD_HALF_WIDTH_M, dyM: 0 },
        sideStrip('ground', ROAD_HALF_WIDTH_M, FAR_M, land, GROUND_DY_M),
        sideStrip('promenade', ROAD_HALF_WIDTH_M, PROMENADE_END_M, water, GROUND_DY_M),
        sideStrip('water', PROMENADE_END_M, FAR_M, water, WATER_DY_M),
      ],
      dashes: true,
      buildings: placeBuildings(path, chunkIndex, seed),
      waterSide: water,
    }
  },
}
