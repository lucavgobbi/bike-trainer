import { boxMesh, type MeshArrays } from '../../../../meshArrays'
import { roadAt, type RoadNode, type RoadPath } from '../../../../roadPath'
import { mixSeed, mulberry32 } from '../../../../rng'
import { FaceBuilder, toWorld, type Frame, type V3 } from '../../shapes'

/** The same chain of ids always gives the same stream: no placement depends on build order. */
export function rngFor(seed: number, ...ids: number[]): () => number {
  let s = seed >>> 0
  for (const id of ids) s = mixSeed(s, id)
  return mulberry32(s)
}

/** Fields lie this far below the road surface (a hair above the far ground layer). */
export const FIELD_DY_M = -0.04

export interface Spot {
  node: RoadNode
  x: number
  y: number
  z: number
  headingRad: number
}

/** The ground point `lateralM` across from the road at `distanceM` (positive = right of travel). */
export function spotAt(path: RoadPath, distanceM: number, lateralM: number): Spot {
  const node = roadAt(path, distanceM)
  return {
    node,
    x: node.x + Math.cos(node.headingRad) * lateralM,
    y: node.y + FIELD_DY_M,
    z: node.z + Math.sin(node.headingRad) * lateralM,
    headingRad: node.headingRad,
  }
}

/**
 * Ground height under a world point: the height of the road cross-section that the point lies on. `guessM` is a road
 * distance near it; a few steps slide it along the path until the point is on the section's perpendicular, which is
 * what the ground strips (built per section) follow, on a bend as well as on a straight.
 */
export function groundAtWorld(path: RoadPath, x: number, z: number, guessM: number): number {
  let d = guessM
  for (let i = 0; i < 16; i++) {
    const n = roadAt(path, d)
    const along = (x - n.x) * Math.sin(n.headingRad) - (z - n.z) * Math.cos(n.headingRad)
    const lateral = (x - n.x) * Math.cos(n.headingRad) + (z - n.z) * Math.sin(n.headingRad)
    // Newton on f(d) = along(d): f' = -(1 - curvature x lateral). On the inside of a bend that factor shrinks towards
    // 0.2 (the strips stop there), so a plain step would crawl; the guard keeps a bad guess from blowing up.
    const step = along / Math.max(0.2, 1 - n.curvature * lateral)
    d += step
    if (Math.abs(step) < 0.001) break
  }
  return roadAt(path, d).y + FIELD_DY_M
}

export const frameOf = (s: Spot, turnRad = 0): Frame => ({ cx: s.x, cy: s.y, cz: s.z, headingRad: s.headingRad + turnRad })

export function colored(mesh: MeshArrays, color: V3): MeshArrays {
  const colors = new Float32Array(mesh.positions.length)
  for (let i = 0; i < colors.length; i += 3) colors.set(color, i)
  return { ...mesh, colors }
}

/** Marks every vertex for the bob shader: (phase, amplitude in metres). Phases stay below the gull threshold. */
export function withBob(mesh: MeshArrays, phase: number, amplitudeM: number): MeshArrays {
  const facade = new Float32Array((mesh.positions.length / 3) * 2)
  for (let i = 0; i < facade.length; i += 2) {
    facade[i] = phase
    facade[i + 1] = amplitudeM
  }
  return { ...mesh, facade }
}

/** A box placed in a frame's own axes: `a` along, `u` up (to the box centre), `c` across. */
export function lbox(f: Frame, a: number, u: number, c: number, sizeA: number, sizeU: number, sizeC: number, color: V3, turnRad = 0): MeshArrays {
  const [cx, cy, cz] = toWorld(f, a, u, c)
  return boxMesh({ cx, cy, cz, sizeAlong: sizeA, sizeUp: sizeU, sizeAcross: sizeC, headingRad: f.headingRad + turnRad, color })
}

/** Flat-shaded cylinder or cone frustum between two points, with caps. */
export function frustum(a: V3, b: V3, r0: number, r1: number, sides: number, color: V3, capColor: V3 = color): MeshArrays {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const dz = b[2] - a[2]
  const len = Math.hypot(dx, dy, dz) || 1
  const ax: V3 = [dx / len, dy / len, dz / len]
  const t: V3 = Math.abs(ax[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]
  const cross = (p: V3, q: V3): V3 => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]]
  const norm = (v: V3): V3 => {
    const l = Math.hypot(...v) || 1
    return [v[0] / l, v[1] / l, v[2] / l]
  }
  const u = norm(cross(ax, t))
  const v = cross(ax, u)
  const ring = (p: V3, r: number, k: number): V3 => {
    const ang = (k / sides) * Math.PI * 2
    const c = Math.cos(ang) * r
    const s = Math.sin(ang) * r
    return [p[0] + u[0] * c + v[0] * s, p[1] + u[1] * c + v[1] * s, p[2] + u[2] * c + v[2] * s]
  }
  const inside: V3 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]
  const f = new FaceBuilder()
  for (let k = 0; k < sides; k++) f.face([ring(a, r0, k), ring(a, r0, k + 1), ring(b, r1, k + 1), ring(b, r1, k)], inside, color)
  const cap = (p: V3, r: number) => {
    if (r <= 0) return
    const pts: V3[] = []
    for (let k = 0; k < sides; k++) pts.push(ring(p, r, k))
    f.face(pts, inside, capColor)
  }
  cap(a, r0)
  cap(b, r1)
  return f.toMesh()
}

/** A tapered bar between two centres: `w` is the chord along `chordDir`, `t` the thickness across it. */
export function taperedBar(p0: V3, p1: V3, chordDir: V3, w0: number, t0: number, w1: number, t1: number, color: V3): MeshArrays {
  const dir: V3 = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]]
  const thick: V3 = [
    chordDir[1] * dir[2] - chordDir[2] * dir[1],
    chordDir[2] * dir[0] - chordDir[0] * dir[2],
    chordDir[0] * dir[1] - chordDir[1] * dir[0],
  ]
  const tl = Math.hypot(...thick) || 1
  const n: V3 = [thick[0] / tl, thick[1] / tl, thick[2] / tl]
  const corner = (p: V3, w: number, t: number, sc: number, st: number): V3 => [
    p[0] + chordDir[0] * w * sc + n[0] * t * st,
    p[1] + chordDir[1] * w * sc + n[1] * t * st,
    p[2] + chordDir[2] * w * sc + n[2] * t * st,
  ]
  const c0 = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => corner(p0, w0 / 2, t0 / 2, a, b))
  const c1 = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => corner(p1, w1 / 2, t1 / 2, a, b))
  const inside: V3 = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, (p0[2] + p1[2]) / 2]
  const f = new FaceBuilder()
  f.face(c0, inside, color)
  f.face(c1, inside, color)
  for (let k = 0; k < 4; k++) f.face([c0[k], c0[(k + 1) % 4], c1[(k + 1) % 4], c1[k]], inside, color)
  return f.toMesh()
}

const RING: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]]

/**
 * A slab between two centres with a vertical chord `heightM` and a thickness `thickM` across the run: the same solid
 * `taperedBar` gives for an upright chord (hedge segments, fence rails), built straight into typed arrays because
 * a chunk has hundreds of them.
 */
export function slabMesh(p0: V3, p1: V3, heightM: number, thickM: number, color: V3): MeshArrays {
  const dx = p1[0] - p0[0]
  const dz = p1[2] - p0[2]
  const run = Math.hypot(dx, dz) || 1
  const nx = ((dz / run) * thickM) / 2
  const nz = ((-dx / run) * thickM) / 2
  const hh = heightM / 2
  const cx = (p0[0] + p1[0]) / 2
  const cy = (p0[1] + p1[1]) / 2
  const cz = (p0[2] + p1[2]) / 2
  const positions = new Float32Array(72)
  const normals = new Float32Array(72)
  const colors = new Float32Array(72)
  const indices = new Uint32Array(36)
  const corner = (end: number, k: number, out: number[], o: number) => {
    const p = end === 0 ? p0 : p1
    const [a, b] = RING[k]
    out[o] = p[0] + nx * b
    out[o + 1] = p[1] + hh * a
    out[o + 2] = p[2] + nz * b
  }
  const q = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
  for (let face = 0; face < 6; face++) {
    // faces 0 and 1 are the ends; 2..5 run between the rings
    if (face < 2) for (let k = 0; k < 4; k++) corner(face, k, q, k * 3)
    else {
      const k = face - 2
      corner(0, k, q, 0)
      corner(0, (k + 1) % 4, q, 3)
      corner(1, (k + 1) % 4, q, 6)
      corner(1, k, q, 9)
    }
    // (b - a) x (c - a), then pointed away from the slab's centre
    const ex = (q[4] - q[1]) * (q[8] - q[2]) - (q[5] - q[2]) * (q[7] - q[1])
    const ey = (q[5] - q[2]) * (q[6] - q[0]) - (q[3] - q[0]) * (q[8] - q[2])
    const ez = (q[3] - q[0]) * (q[7] - q[1]) - (q[4] - q[1]) * (q[6] - q[0])
    const len = Math.hypot(ex, ey, ez) || 1
    const fx = (q[0] + q[3] + q[6] + q[9]) / 4 - cx
    const fy = (q[1] + q[4] + q[7] + q[10]) / 4 - cy
    const fz = (q[2] + q[5] + q[8] + q[11]) / 4 - cz
    const flip = ex * fx + ey * fy + ez * fz < 0
    const s = flip ? -1 / len : 1 / len
    for (let i = 0; i < 4; i++) {
      const src = (flip ? 3 - i : i) * 3
      const o = (face * 4 + i) * 3
      positions[o] = q[src]
      positions[o + 1] = q[src + 1]
      positions[o + 2] = q[src + 2]
      normals[o] = ex * s
      normals[o + 1] = ey * s
      normals[o + 2] = ez * s
      colors[o] = color[0]
      colors[o + 1] = color[1]
      colors[o + 2] = color[2]
    }
    const base = face * 4
    const io = face * 6
    indices[io] = base
    indices[io + 1] = base + 1
    indices[io + 2] = base + 2
    indices[io + 3] = base
    indices[io + 4] = base + 2
    indices[io + 5] = base + 3
  }
  return { positions, normals, colors, indices }
}

/** A prism along the heading with an arbitrary (across, up) profile, closed by flat ends. Used for gambrel roofs. */
export function profilePrism(f: Frame, lengthM: number, profile: [number, number][], color: V3): MeshArrays {
  const A = lengthM / 2
  const w = (a: number, p: [number, number]) => toWorld(f, a, p[1], p[0])
  const inside = w(0, [0, Math.max(...profile.map((p) => p[1])) / 3])
  const fb = new FaceBuilder()
  fb.face(profile.map((p) => w(A, p)), inside, color)
  fb.face(profile.map((p) => w(-A, p)), inside, color)
  for (let i = 0; i < profile.length - 1; i++) {
    const p = profile[i]
    const q = profile[i + 1]
    fb.face([w(-A, p), w(A, p), w(A, q), w(-A, q)], inside, color)
  }
  return fb.toMesh()
}
