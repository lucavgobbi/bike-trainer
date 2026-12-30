import type { RoadNode } from './roadPath'

/** One side of a node whose reach stops at another part of the route. */
export interface Trim {
  nodeIndex: number
  /** The route segment (node j to j + 1) that stops it. */
  segmentIndex: number
  reachM: number
}

/** Furthest a ground strip ever runs from the road centre; beyond every theme's far strip edge. */
export const MAX_REACH_M = 500
const CELL_M = 50
const KEY_STRIDE = 1 << 21
const KEY_OFFSET = 1 << 20

const cellKey = (cx: number, cz: number) => (cx + KEY_OFFSET) * KEY_STRIDE + (cz + KEY_OFFSET)

/**
 * For every node, how far its lateral ray runs on each side: half the distance to the first route segment the ray
 * crosses (the two segments touching the node excluded), capped at MAX_REACH_M. Right is +lateral, the direction
 * (cos ψ, sin ψ). Returns every trimmed side with the segment that trims it.
 */
export function computeReach(nodes: RoadNode[]): Trim[] {
  const trims: Trim[] = []
  const grid = new Map<number, number[]>()
  for (let j = 0; j < nodes.length - 1; j++) {
    const p = nodes[j]
    const q = nodes[j + 1]
    const x0 = Math.floor(Math.min(p.x, q.x) / CELL_M)
    const x1 = Math.floor(Math.max(p.x, q.x) / CELL_M)
    const z0 = Math.floor(Math.min(p.z, q.z) / CELL_M)
    const z1 = Math.floor(Math.max(p.z, q.z) / CELL_M)
    for (let cx = x0; cx <= x1; cx++) {
      for (let cz = z0; cz <= z1; cz++) {
        const key = cellKey(cx, cz)
        const list = grid.get(key)
        if (list) list.push(j)
        else grid.set(key, [j])
      }
    }
  }
  const maxT = 2 * MAX_REACH_M

  /** The segment the last castRay() stopped at, or -1. */
  let hit = -1

  /** Distance along the ray (ax, az) + t·(ux, uz) to the nearest segment other than i − 1 and i, or Infinity. */
  const castRay = (i: number, ax: number, az: number, ux: number, uz: number): number => {
    let best = Infinity
    hit = -1
    let cx = Math.floor(ax / CELL_M)
    let cz = Math.floor(az / CELL_M)
    const stepX = ux > 0 ? 1 : -1
    const stepZ = uz > 0 ? 1 : -1
    const deltaX = ux === 0 ? Infinity : CELL_M / Math.abs(ux)
    const deltaZ = uz === 0 ? Infinity : CELL_M / Math.abs(uz)
    let nextX = ux === 0 ? Infinity : ((ux > 0 ? cx + 1 : cx) * CELL_M - ax) / ux
    let nextZ = uz === 0 ? Infinity : ((uz > 0 ? cz + 1 : cz) * CELL_M - az) / uz
    let entry = 0
    while (entry <= maxT && entry <= best) {
      const list = grid.get(cellKey(cx, cz))
      if (list) {
        for (const j of list) {
          if (j === i || j === i - 1) continue
          const p = nodes[j]
          const ex = nodes[j + 1].x - p.x
          const ez = nodes[j + 1].z - p.z
          const den = ux * ez - uz * ex
          if (Math.abs(den) < 1e-12) continue
          const wx = p.x - ax
          const wz = p.z - az
          const t = (wx * ez - wz * ex) / den
          const v = (wx * uz - wz * ux) / den
          if (t > 0 && v >= -1e-9 && v <= 1 + 1e-9 && t < best) {
            best = t
            hit = j
          }
        }
      }
      if (nextX < nextZ) {
        entry = nextX
        nextX += deltaX
        cx += stepX
      } else {
        entry = nextZ
        nextZ += deltaZ
        cz += stepZ
      }
    }
    return best
  }

  for (let i = 0; i < nodes.length; i++) {
    const a = nodes[i]
    const ux = Math.cos(a.headingRad)
    const uz = Math.sin(a.headingRad)
    a.reachRightM = Math.min(MAX_REACH_M, castRay(i, a.x, a.z, ux, uz) / 2)
    if (a.reachRightM < MAX_REACH_M) trims.push({ nodeIndex: i, segmentIndex: hit, reachM: a.reachRightM })
    a.reachLeftM = Math.min(MAX_REACH_M, castRay(i, a.x, a.z, -ux, -uz) / 2)
    if (a.reachLeftM < MAX_REACH_M) trims.push({ nodeIndex: i, segmentIndex: hit, reachM: a.reachLeftM })
  }
  return trims
}
