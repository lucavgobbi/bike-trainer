import type { RoadNode } from './roadPath'

/** Furthest a ground strip ever runs from the road centre. */
export const MAX_REACH_M = 400
const CELL_M = 50
const KEY_STRIDE = 1 << 21
const KEY_OFFSET = 1 << 20

const cellKey = (cx: number, cz: number) => (cx + KEY_OFFSET) * KEY_STRIDE + (cz + KEY_OFFSET)

/**
 * For every node, how far its lateral ray runs on each side before another node of the route is nearer
 * (the Voronoi bisector), capped at MAX_REACH_M. Right is +lateral, the direction (cos ψ, sin ψ).
 */
export function computeReach(nodes: RoadNode[]): void {
  const grid = new Map<number, number[]>()
  for (let i = 0; i < nodes.length; i++) {
    const key = cellKey(Math.floor(nodes[i].x / CELL_M), Math.floor(nodes[i].z / CELL_M))
    const list = grid.get(key)
    if (list) list.push(i)
    else grid.set(key, [i])
  }
  const maxRing = Math.ceil((2 * MAX_REACH_M) / CELL_M) + 1
  for (let i = 0; i < nodes.length; i++) {
    const a = nodes[i]
    const ux = Math.cos(a.headingRad)
    const uz = Math.sin(a.headingRad)
    let right = MAX_REACH_M
    let left = MAX_REACH_M
    const cx = Math.floor(a.x / CELL_M)
    const cz = Math.floor(a.z / CELL_M)
    const visit = (gx: number, gz: number) => {
      const list = grid.get(cellKey(gx, gz))
      if (!list) return
      for (const j of list) {
        if (j === i) continue
        const dx = nodes[j].x - a.x
        const dz = nodes[j].z - a.z
        const s = ux * dx + uz * dz
        if (s > 1e-9) right = Math.min(right, (dx * dx + dz * dz) / (2 * s))
        else if (s < -1e-9) left = Math.min(left, (dx * dx + dz * dz) / (-2 * s))
      }
    }
    for (let r = 0; r <= maxRing; r++) {
      // d2/(2|s|) ≥ distance/2, so a node beyond 2× the larger reach cannot lower either one
      if ((r - 1) * CELL_M > 2 * Math.max(right, left)) break
      if (r === 0) visit(cx, cz)
      else {
        for (let g = -r; g <= r; g++) {
          visit(cx + g, cz - r)
          visit(cx + g, cz + r)
        }
        for (let g = -r + 1; g <= r - 1; g++) {
          visit(cx - r, cz + g)
          visit(cx + r, cz + g)
        }
      }
    }
    a.reachRightM = right
    a.reachLeftM = left
  }
}
