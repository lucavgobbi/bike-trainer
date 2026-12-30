import { AHEAD_M, BEHIND_M, CHUNK_M, chunkCount, chunkRange, DISPOSE_MARGIN_CHUNKS } from './chunks'
import { buildStrip, ROAD_HALF_WIDTH_M, type MeshArrays } from './meshArrays'
import { MAX_REACH_M } from './reach'
import type { RoadPath } from './roadPath'

/** Ground trimmed closer to the road than this gets the trimming road drawn too; further out the fog hides the gap. */
export const NEIGHBOUR_REACH_M = 150
/** Two chunks further apart than this are never live together through the window alone. */
const WINDOW_CHUNKS = Math.ceil((AHEAD_M + BEHIND_M) / CHUNK_M) + 2 * DISPOSE_MARGIN_CHUNKS
/** Offsets across a road that must stay clear of another chunk's ground: the middle and just inside both edges. */
const PROBES_M = [0, ROAD_HALF_WIDTH_M - 0.5, 0.5 - ROAD_HALF_WIDTH_M]

/**
 * For every chunk, the other chunks to draw with it because their road trims its ground: the ground stops halfway to
 * that road, so without them the other half is a hole showing the sky. A chunk whose own ground would lie on a road
 * that can be live at the same time is left out: where the route crosses itself, the crossing street would put its
 * pavement and railings across the rider's road.
 */
export function chunkNeighbours(path: RoadPath): number[][] {
  const count = chunkCount(path.lengthM)
  const chunkOf = (nodeIndex: number) => Math.min(count - 1, Math.floor(path.nodes[nodeIndex].distanceM / CHUNK_M))
  const sets = Array.from({ length: count }, () => new Set<number>())
  for (const t of path.trims) {
    if (t.reachM > NEIGHBOUR_REACH_M) continue
    const own = chunkOf(t.nodeIndex)
    const other = chunkOf(t.segmentIndex)
    if (other !== own) sets[own].add(other)
  }

  const grounds = new Map<number, MeshArrays[]>()
  const groundOf = (index: number): MeshArrays[] => {
    let g = grounds.get(index)
    if (!g) {
      const { from, to } = chunkRange(index, path.lengthM)
      g = [
        buildStrip(path, from, to, { innerM: ROAD_HALF_WIDTH_M, outerM: MAX_REACH_M, dyM: 0 }),
        buildStrip(path, from, to, { innerM: -MAX_REACH_M, outerM: -ROAD_HALF_WIDTH_M, dyM: 0 }),
      ]
      grounds.set(index, g)
    }
    return g
  }
  const verdicts = new Map<number, boolean>()
  const covers = (groundIndex: number, roadIndex: number): boolean => {
    const key = groundIndex * count + roadIndex
    let v = verdicts.get(key)
    if (v === undefined) verdicts.set(key, (v = groundCoversRoad(groundOf(groundIndex), path, roadIndex)))
    return v
  }
  return sets.map((s, own) =>
    [...s]
      .filter((other) => {
        for (let c = Math.max(0, own - WINDOW_CHUNKS); c <= Math.min(count - 1, own + WINDOW_CHUNKS); c++) {
          if (c !== other && covers(other, c)) return false
        }
        return true
      })
      .toSorted((a, b) => a - b),
  )
}

function groundCoversRoad(ground: readonly MeshArrays[], path: RoadPath, roadIndex: number): boolean {
  const { from, to } = chunkRange(roadIndex, path.lengthM)
  const first = Math.floor(from / path.spacingM)
  const last = Math.min(path.nodes.length - 1, Math.ceil(to / path.spacingM))
  for (const { positions: p, indices } of ground) {
    for (let t = 0; t < indices.length; t += 3) {
      const a = indices[t] * 3
      const b = indices[t + 1] * 3
      const c = indices[t + 2] * 3
      const minX = Math.min(p[a], p[b], p[c])
      const maxX = Math.max(p[a], p[b], p[c])
      const minZ = Math.min(p[a + 2], p[b + 2], p[c + 2])
      const maxZ = Math.max(p[a + 2], p[b + 2], p[c + 2])
      const det = (p[b + 2] - p[c + 2]) * (p[a] - p[c]) + (p[c] - p[b]) * (p[a + 2] - p[c + 2])
      if (Math.abs(det) < 1e-6) continue // trimmed to nothing
      for (let i = first; i <= last; i++) {
        const n = path.nodes[i]
        for (const off of PROBES_M) {
          const x = n.x + Math.cos(n.headingRad) * off
          const z = n.z + Math.sin(n.headingRad) * off
          if (x < minX || x > maxX || z < minZ || z > maxZ) continue
          const l1 = ((p[b + 2] - p[c + 2]) * (x - p[c]) + (p[c] - p[b]) * (z - p[c + 2])) / det
          const l2 = ((p[c + 2] - p[a + 2]) * (x - p[c]) + (p[a] - p[c]) * (z - p[c + 2])) / det
          if (l1 >= 0 && l2 >= 0 && l1 + l2 <= 1) return true
        }
      }
    }
  }
  return false
}
