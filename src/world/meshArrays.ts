import { roadAt, type RoadPath } from './roadPath'

/** Pure typed arrays; the three.js layer turns them into geometry. */
export interface MeshArrays {
  positions: Float32Array
  normals: Float32Array
  colors?: Float32Array
  indices: Uint32Array
}

export const EMPTY_MESH: MeshArrays = {
  positions: new Float32Array(0),
  normals: new Float32Array(0),
  indices: new Uint32Array(0),
}

export const ROAD_HALF_WIDTH_M = 3.5
export const MAX_INNER_FRACTION = 0.8
export const SECTION_STEP_M = 10

export function sectionDistances(from: number, to: number, maxStepM: number = SECTION_STEP_M): number[] {
  if (!(to > from)) return []
  const n = Math.ceil((to - from) / maxStepM)
  const out: number[] = []
  for (let k = 0; k <= n; k++) out.push(from + ((to - from) * k) / n)
  return out
}

/** On the inside of a bend an offset beyond 0.8/|κ| would fold the strip over itself. */
export function clampLateral(lateralM: number, curvature: number): number {
  if (curvature > 0 && lateralM > 0) return Math.min(lateralM, MAX_INNER_FRACTION / curvature)
  if (curvature < 0 && lateralM < 0) return Math.max(lateralM, MAX_INNER_FRACTION / curvature)
  return lateralM
}

/** Surface normal of a road node: normalize(cross(right, forward3D)) = (−sinψ·sinφ, cosφ, cosψ·sinφ). */
function surfaceNormal(headingRad: number, gradePct: number): [number, number, number] {
  const phi = Math.atan(gradePct / 100)
  return [-Math.sin(headingRad) * Math.sin(phi), Math.cos(phi), Math.cos(headingRad) * Math.sin(phi)]
}

interface Section {
  distanceM: number
  innerM: number
  outerM: number
}

/** Builds a quad strip through cross-sections (inner, outer per section), two triangles per quad facing up. */
function stripThrough(path: RoadPath, sections: Section[], dyM: number): MeshArrays {
  const n = sections.length
  if (n < 2) return EMPTY_MESH
  const positions = new Float32Array(n * 6)
  const normals = new Float32Array(n * 6)
  const indices = new Uint32Array((n - 1) * 6)
  sections.forEach((s, k) => {
    const node = roadAt(path, s.distanceM)
    const rx = Math.cos(node.headingRad)
    const rz = Math.sin(node.headingRad)
    const nrm = surfaceNormal(node.headingRad, node.gradePct)
    const lateral = [s.innerM, s.outerM]
    for (let side = 0; side < 2; side++) {
      const o = (k * 2 + side) * 3
      positions[o] = node.x + rx * lateral[side]
      positions[o + 1] = node.y + dyM
      positions[o + 2] = node.z + rz * lateral[side]
      normals.set(nrm, o)
    }
  })
  for (let k = 0; k < n - 1; k++) {
    const a = k * 2
    const b = a + 1
    const c = a + 2
    const d = a + 3
    indices.set([a, b, c, b, d, c], k * 6)
  }
  return { positions, normals, indices }
}

export function buildStrip(
  path: RoadPath,
  from: number,
  to: number,
  o: { innerM: number; outerM: number; dyM: number },
): MeshArrays {
  const sections = sectionDistances(from, to, SECTION_STEP_M).map((distanceM) => {
    const kappa = roadAt(path, distanceM).curvature
    return { distanceM, innerM: clampLateral(o.innerM, kappa), outerM: clampLateral(o.outerM, kappa) }
  })
  return stripThrough(path, sections, o.dyM)
}

/** One quad per dash whose start is in [from, to); the end is clamped to the path length. */
export function buildDashes(
  path: RoadPath,
  from: number,
  to: number,
  o: { periodM?: number; lengthM?: number; widthM?: number; dyM?: number } = {},
): MeshArrays {
  const period = o.periodM ?? 9
  const length = o.lengthM ?? 3
  const half = (o.widthM ?? 0.2) / 2
  const dy = o.dyM ?? 0.03
  const parts: MeshArrays[] = []
  for (let k = Math.ceil(from / period); k * period < to; k++) {
    const start = k * period
    const end = Math.min(start + length, path.lengthM)
    if (!(end > start)) continue
    parts.push(
      stripThrough(
        path,
        [
          { distanceM: start, innerM: -half, outerM: half },
          { distanceM: end, innerM: -half, outerM: half },
        ],
        dy,
      ),
    )
  }
  return mergeMeshes(parts)
}

/** A box with flat normals and one colour; "along" follows the heading. */
export function boxMesh(o: {
  cx: number
  cy: number
  cz: number
  sizeAlong: number
  sizeUp: number
  sizeAcross: number
  headingRad: number
  color: [number, number, number]
}): MeshArrays {
  const s = Math.sin(o.headingRad)
  const c = Math.cos(o.headingRad)
  type V = [number, number, number]
  const axes: V[] = [
    [s, 0, -c], // along
    [0, 1, 0], // up
    [c, 0, s], // across
  ]
  const half = [o.sizeAlong / 2, o.sizeUp / 2, o.sizeAcross / 2]
  const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
  const positions = new Float32Array(72)
  const normals = new Float32Array(72)
  const colors = new Float32Array(72)
  const indices = new Uint32Array(36)
  let f = 0
  for (let axis = 0; axis < 3; axis++) {
    for (const sign of [1, -1]) {
      const n = axes[axis].map((v) => v * sign) as V
      const uAxis = (axis + 1) % 3
      const u = axes[uAxis]
      const v = cross(n, u) // u × v = n, so the quad faces outward
      const hu = half[uAxis]
      const vAxis = [0, 1, 2].find((i) => i !== axis && i !== uAxis) as number
      const hv = half[vAxis]
      const corners: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]]
      corners.forEach(([cu, cv], i) => {
        const o3 = (f * 4 + i) * 3
        for (let k = 0; k < 3; k++) {
          const centre = [o.cx, o.cy, o.cz][k]
          positions[o3 + k] = centre + n[k] * half[axis] + u[k] * cu * hu + v[k] * cv * hv
          normals[o3 + k] = n[k]
          colors[o3 + k] = o.color[k]
        }
      })
      const base = f * 4
      indices.set([base, base + 1, base + 2, base, base + 2, base + 3], f * 6)
      f++
    }
  }
  return { positions, normals, colors, indices }
}

export function mergeMeshes(parts: MeshArrays[]): MeshArrays {
  if (parts.length === 0) return EMPTY_MESH
  const withColors = parts.filter((p) => p.colors).length
  if (withColors !== 0 && withColors !== parts.length) throw new Error('Cannot merge coloured and uncoloured meshes')
  const vertexTotal = parts.reduce((n, p) => n + p.positions.length, 0)
  const indexTotal = parts.reduce((n, p) => n + p.indices.length, 0)
  const positions = new Float32Array(vertexTotal)
  const normals = new Float32Array(vertexTotal)
  const colors = withColors ? new Float32Array(vertexTotal) : undefined
  const indices = new Uint32Array(indexTotal)
  let vo = 0
  let io = 0
  for (const p of parts) {
    positions.set(p.positions, vo)
    normals.set(p.normals, vo)
    if (colors && p.colors) colors.set(p.colors, vo)
    const base = vo / 3
    for (let i = 0; i < p.indices.length; i++) indices[io + i] = p.indices[i] + base
    vo += p.positions.length
    io += p.indices.length
  }
  return colors ? { positions, normals, colors, indices } : { positions, normals, indices }
}

export function triangleCount(m: MeshArrays): number {
  return m.indices.length / 3
}
