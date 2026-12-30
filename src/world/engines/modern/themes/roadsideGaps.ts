import type { ChunkLayout } from '../../../layout'
import { clampLateral, ROAD_HALF_WIDTH_M, type MeshArrays } from '../../../meshArrays'
import { roadAt, type RoadPath } from '../../../roadPath'
import { mixSeed, mulberry32 } from '../../../rng'

/** What counts as "something there": this tall, and this close to the road. */
export const TALL_M = 2.5
export const NEAR_M = 60
/** Tries per slot, spread along it, before giving up. */
const TRIES = 5

export interface Gap {
  distanceM: number
  side: 1 | -1
  /** Free ground from the centre line outwards at the spot, at most NEAR_M. */
  roomM: number
  /** The slot's own random stream. */
  rand: () => number
  /** True when nothing stands within `radiusM` of the spot `offsetM` out from the centre line on this side. */
  clear: (offsetM: number, radiusM: number) => boolean
}

interface Standing {
  d: number
  lat: number
}

/** Every third vertex of the standing objects as (distance, lateral): the tall ones, and all of them. */
function standing(path: RoadPath, layout: ChunkLayout, meshes: readonly MeshArrays[]): { tall: Standing[]; all: Standing[] } {
  const first = Math.max(0, Math.floor(layout.fromM / path.spacingM))
  const last = Math.min(path.nodes.length - 1, Math.ceil(layout.toM / path.spacingM))
  const tall: Standing[] = []
  const all: Standing[] = []
  for (const { positions } of meshes) {
    for (let i = 0; i < positions.length; i += 9) {
      const x = positions[i]
      const z = positions[i + 2]
      let best = Infinity
      let at = path.nodes[first]
      for (let k = first; k <= last; k++) {
        const n = path.nodes[k]
        const sq = (x - n.x) ** 2 + (z - n.z) ** 2
        if (sq < best) {
          best = sq
          at = n
        }
      }
      if (best > NEAR_M * NEAR_M) continue
      const s = Math.sin(at.headingRad)
      const c = Math.cos(at.headingRad)
      const spot = { d: at.distanceM + (x - at.x) * s - (z - at.z) * c, lat: (x - at.x) * c + (z - at.z) * s }
      all.push(spot)
      if (positions[i + 1] - at.y > TALL_M) tall.push(spot)
    }
  }
  return { tall, all }
}

/**
 * Fills the stretches where a side of the road would otherwise be bare: each side is cut into slots of `slotM` (a
 * divisor of the chunk length), and each slot without a tall object is offered to
 * `fill` at a few spots along it until one gives something back. Slots are fixed to the route and lie within one
 * chunk, so no chunk depends on what its neighbours hold.
 */
export function fillGaps<T>(path: RoadPath, layout: ChunkLayout, seed: number, slotM: number, meshes: readonly MeshArrays[], fill: (gap: Gap) => T | null): T[] {
  const { tall, all } = standing(path, layout, meshes)
  const out: T[] = []
  for (let from = layout.fromM; from < layout.toM - 1; from += slotM) {
    const to = Math.min(from + slotM, layout.toM)
    for (const side of [1, -1] as const) {
      if (tall.some((t) => t.d >= from && t.d < to && t.lat * side > ROAD_HALF_WIDTH_M)) continue
      const rand = mulberry32(mixSeed(mixSeed(seed, side === 1 ? 9900 : 9901), Math.round(from / slotM)))
      const start = rand()
      for (let k = 0; k < TRIES; k++) {
        const distanceM = from + (to - from) * (0.1 + 0.8 * ((start + k / TRIES) % 1))
        const roomM = Math.abs(clampLateral(side * NEAR_M, roadAt(path, distanceM)))
        const clear = (offsetM: number, radiusM: number) =>
          !all.some((o) => (o.d - distanceM) ** 2 + (o.lat - side * offsetM) ** 2 < radiusM * radiusM)
        const made = fill({ distanceM, side, roomM, rand, clear })
        if (made === null) continue
        out.push(made)
        break
      }
    }
  }
  return out
}
