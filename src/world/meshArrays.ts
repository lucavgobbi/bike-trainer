import { roadAt, type RoadNode, type RoadPath } from './roadPath'

/** Pure typed arrays; the three.js layer turns them into geometry. */
export interface MeshArrays {
  positions: Float32Array
  normals: Float32Array
  colors?: Float32Array
  /** Only when asked for (see buildStrip / boxMesh). */
  uvs?: Float32Array
  /** Per-vertex id of the primitive (box, tube, strip...) a vertex came from; only when mergeMeshes is asked for it. */
  primitives?: Uint32Array
  /** Two engine-specific floats per vertex (the Modern engine's facade style and seed); only when an engine sets it. */
  facade?: Float32Array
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
/** Strip UVs: one texture tile covers this many metres. */
export const UV_TILE_M = 10

export function sectionDistances(from: number, to: number, maxStepM: number = SECTION_STEP_M): number[] {
  if (!(to > from)) return []
  const n = Math.ceil((to - from) / maxStepM)
  const out: number[] = []
  for (let k = 0; k <= n; k++) out.push(from + ((to - from) * k) / n)
  return out
}

export type LateralLimits = Pick<RoadNode, 'curvature' | 'reachRightM' | 'reachLeftM'>

/**
 * On the inside of a bend an offset beyond 0.8/|κ| would fold the strip over itself. Unless `reach` is false, the offset
 * also stops where another part of the route is nearer (the node's free reach on that side).
 */
export function clampLateral(lateralM: number, at: LateralLimits, opts: { reach?: boolean } = {}): number {
  const curvature = at.curvature
  let lateral = lateralM
  if (curvature > 0 && lateral > 0) lateral = Math.min(lateral, MAX_INNER_FRACTION / curvature)
  else if (curvature < 0 && lateral < 0) lateral = Math.max(lateral, MAX_INNER_FRACTION / curvature)
  if (opts.reach === false) return lateral
  return Math.min(Math.max(lateral, -at.reachLeftM), at.reachRightM)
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
function stripThrough(path: RoadPath, sections: Section[], dyM: number, withUvs = false): MeshArrays {
  const n = sections.length
  if (n < 2) return EMPTY_MESH
  const positions = new Float32Array(n * 6)
  const normals = new Float32Array(n * 6)
  const indices = new Uint32Array((n - 1) * 6)
  const uvs = withUvs ? new Float32Array(n * 4) : undefined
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
      if (uvs) {
        uvs[(k * 2 + side) * 2] = s.distanceM / UV_TILE_M
        uvs[(k * 2 + side) * 2 + 1] = lateral[side] / UV_TILE_M
      }
    }
  })
  for (let k = 0; k < n - 1; k++) {
    const a = k * 2
    const b = a + 1
    const c = a + 2
    const d = a + 3
    indices.set([a, b, c, b, d, c], k * 6)
  }
  return uvs ? { positions, normals, indices, uvs } : { positions, normals, indices }
}

export function buildStrip(
  path: RoadPath,
  from: number,
  to: number,
  o: { innerM: number; outerM: number; dyM: number; uvs?: boolean; reach?: boolean },
): MeshArrays {
  const sections = sectionDistances(from, to, SECTION_STEP_M).map((distanceM) => {
    const node = roadAt(path, distanceM)
    const opts = { reach: o.reach ?? true }
    return { distanceM, innerM: clampLateral(o.innerM, node, opts), outerM: clampLateral(o.outerM, node, opts) }
  })
  return stripThrough(path, sections, o.dyM, o.uvs ?? false)
}

/** One quad per dash whose start is in [from, to); the end is clamped to the path length. */
export function buildDashes(
  path: RoadPath,
  from: number,
  to: number,
  o: { periodM?: number; lengthM?: number; widthM?: number; dyM?: number; uvs?: boolean } = {},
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
        o.uvs ?? false,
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
  /** u runs along the face's width and v up the face, both in metres (top and bottom faces: across, along). */
  uvs?: boolean
  /** World height that v = 0 sits at on side faces (default: the box's base). */
  uvOriginY?: number
  /** With uvs: the top face gets this one UV on every vertex (a blank part of a texture, e.g. no windows on roofs). */
  uvTop?: [number, number]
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
  const uvs = o.uvs ? new Float32Array(48) : undefined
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
        if (uvs) {
          const uv = (f * 4 + i) * 2
          if (axis === 1 && sign === 1 && o.uvTop) {
            uvs[uv] = o.uvTop[0]
            uvs[uv + 1] = o.uvTop[1]
          } else if (axis === 1) {
            // top and bottom: u across, v along
            uvs[uv] = (cu + 1) * hu
            uvs[uv + 1] = (cv + 1) * hv
          } else {
            // side faces: u runs along the horizontal axis of the face, v is the real height above uvOriginY,
            // so the texture is upright on every side
            const h = axis === 0 ? 2 : 0
            uvs[uv] = (positions[o3] - o.cx) * axes[h][0] + (positions[o3 + 2] - o.cz) * axes[h][2] + half[h]
            uvs[uv + 1] = positions[o3 + 1] - (o.uvOriginY ?? o.cy - half[1])
          }
        }
      })
      const base = f * 4
      indices.set([base, base + 1, base + 2, base, base + 2, base + 3], f * 6)
      f++
    }
  }
  return uvs ? { positions, normals, colors, indices, uvs } : { positions, normals, colors, indices }
}

export function mergeMeshes(parts: MeshArrays[], opts: { primitives?: boolean } = {}): MeshArrays {
  if (parts.length === 0) return EMPTY_MESH
  const withColors = parts.filter((p) => p.colors).length
  if (withColors !== 0 && withColors !== parts.length) throw new Error('Cannot merge coloured and uncoloured meshes')
  const withUvs = parts.filter((p) => p.uvs).length
  if (withUvs !== 0 && withUvs !== parts.length) throw new Error('Cannot merge meshes with and without UVs')
  const vertexTotal = parts.reduce((n, p) => n + p.positions.length, 0)
  const indexTotal = parts.reduce((n, p) => n + p.indices.length, 0)
  const positions = new Float32Array(vertexTotal)
  const normals = new Float32Array(vertexTotal)
  const colors = withColors ? new Float32Array(vertexTotal) : undefined
  const uvs = withUvs ? new Float32Array((vertexTotal / 3) * 2) : undefined
  const withFacade = parts.filter((p) => p.facade).length
  if (withFacade !== 0 && withFacade !== parts.length) throw new Error('Cannot merge meshes with and without facade data')
  const facade = withFacade ? new Float32Array((vertexTotal / 3) * 2) : undefined
  const primitives = opts.primitives ? new Uint32Array(vertexTotal / 3) : undefined
  let nextPrimitive = 0
  const indices = new Uint32Array(indexTotal)
  let vo = 0
  let io = 0
  for (const p of parts) {
    positions.set(p.positions, vo)
    normals.set(p.normals, vo)
    if (colors && p.colors) colors.set(p.colors, vo)
    if (uvs && p.uvs) uvs.set(p.uvs, (vo / 3) * 2)
    if (facade && p.facade) facade.set(p.facade, (vo / 3) * 2)
    if (primitives) {
      // parts that are already merged keep their own primitives, shifted so ids never collide
      const first = vo / 3
      let top = 0
      for (let i = 0; i < p.positions.length / 3; i++) {
        const id = p.primitives ? p.primitives[i] : 0
        primitives[first + i] = nextPrimitive + id
        if (id > top) top = id
      }
      nextPrimitive += top + 1
    }
    const base = vo / 3
    for (let i = 0; i < p.indices.length; i++) indices[io + i] = p.indices[i] + base
    vo += p.positions.length
    io += p.indices.length
  }
  const out: MeshArrays = { positions, normals, indices }
  if (colors) out.colors = colors
  if (uvs) out.uvs = uvs
  if (primitives) out.primitives = primitives
  if (facade) out.facade = facade
  return out
}

export function triangleCount(m: MeshArrays): number {
  return m.indices.length / 3
}
