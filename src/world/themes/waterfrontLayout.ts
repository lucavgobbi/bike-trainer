import { chunkRange } from '../chunks'
import type { BuildingPlacement, ChunkLayout, StripLayout } from '../layout'
import { clampLateral, ROAD_HALF_WIDTH_M } from '../meshArrays'
import { mixSeed, mulberry32 } from '../rng'
import { roadAt, type RoadPath } from '../roadPath'

/** Engine-agnostic Waterfront layout maths, shared by every engine's Waterfront theme (so each draws the same world). */
export const FAR_M = 400
const PROMENADE_END_M = 10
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
    // inside of a bend, or facing another part of the route, the footprint would not fit: skip it (not re-drawn)
    const lateral = land * (setbackM + depthM)
    const blocked = [d, d + lengthM / 2, d + lengthM].some((at) => clampLateral(lateral, roadAt(path, at)) !== lateral)
    if (!blocked) out.push({ distanceM: d, lengthM, depthM, heightM, setbackM, colorIndex, side: land })
    d += lengthM + 4 + extra
  }
  return out
}

function sideStrip(kind: StripLayout['kind'], a: number, b: number, side: 1 | -1, dyM: number): StripLayout {
  const [lo, hi] = [a * side, b * side].toSorted((p, q) => p - q)
  return { kind, innerM: lo, outerM: hi, dyM }
}

/** The chunk's strips (road, land, promenade, water), dashes and buildings: plain data, no colours or meshes. */
export function waterfrontLayout(path: RoadPath, chunkIndex: number, seed: number): ChunkLayout {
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
}
