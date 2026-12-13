import type { MeshArrays } from '../../meshArrays'

export type V3 = [number, number, number]

/** Flat-shaded convex faces with one colour each; the winding is fixed so the normal faces away from `inside`. */
export class FaceBuilder {
  private readonly positions: number[] = []
  private readonly normals: number[] = []
  private readonly colors: number[] = []
  private readonly uvs: number[] = []
  private readonly indices: number[] = []

  face(verts: V3[], inside: V3, color: V3, uvs?: [number, number][]): void {
    const [a, b, c] = verts
    let nx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1])
    let ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2])
    let nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
    const len = Math.hypot(nx, ny, nz) || 1
    nx /= len
    ny /= len
    nz /= len
    const n = verts.length
    const cx = verts.reduce((s, v) => s + v[0], 0) / n - inside[0]
    const cy = verts.reduce((s, v) => s + v[1], 0) / n - inside[1]
    const cz = verts.reduce((s, v) => s + v[2], 0) / n - inside[2]
    const flip = nx * cx + ny * cy + nz * cz < 0
    const order = verts.map((_, i) => i)
    if (flip) order.reverse()
    const base = this.positions.length / 3
    for (const i of order) {
      this.positions.push(...verts[i])
      this.normals.push(flip ? -nx : nx, flip ? -ny : ny, flip ? -nz : nz)
      this.colors.push(...color)
      if (uvs) this.uvs.push(...uvs[i])
    }
    for (let k = 1; k < n - 1; k++) this.indices.push(base, base + k, base + k + 1)
  }

  toMesh(withUvs = false): MeshArrays {
    const mesh: MeshArrays = {
      positions: new Float32Array(this.positions),
      normals: new Float32Array(this.normals),
      colors: new Float32Array(this.colors),
      indices: new Uint32Array(this.indices),
    }
    if (withUvs) mesh.uvs = new Float32Array(this.uvs)
    return mesh
  }
}

export interface Frame {
  cx: number
  cy: number
  cz: number
  headingRad: number
}

/** Local (along, up, across) → world, with the same axes as boxMesh. */
export function toWorld(f: Frame, a: number, u: number, c: number): V3 {
  const s = Math.sin(f.headingRad)
  const co = Math.cos(f.headingRad)
  return [f.cx + s * a + co * c, f.cy + u, f.cz - co * a + s * c]
}

/** A gable roof: ridge along the heading, base at cy. Metres UVs. */
export function gableRoofMesh(o: Frame & { sizeAlong: number; sizeAcross: number; rise: number; color: V3; uvs?: boolean }): MeshArrays {
  const A = o.sizeAlong / 2
  const C = o.sizeAcross / 2
  const w = (a: number, u: number, c: number) => toWorld(o, a, u, c)
  const inside = w(0, o.rise / 3, 0)
  const f = new FaceBuilder()
  const slope = Math.hypot(C, o.rise)
  f.face([w(-A, 0, C), w(A, 0, C), w(A, o.rise, 0), w(-A, o.rise, 0)], inside, o.color, [[0, 0], [o.sizeAlong, 0], [o.sizeAlong, slope], [0, slope]])
  f.face([w(A, 0, -C), w(-A, 0, -C), w(-A, o.rise, 0), w(A, o.rise, 0)], inside, o.color, [[0, 0], [o.sizeAlong, 0], [o.sizeAlong, slope], [0, slope]])
  f.face([w(A, 0, -C), w(A, 0, C), w(A, o.rise, 0)], inside, o.color, [[0, 0], [o.sizeAcross, 0], [C, o.rise]])
  f.face([w(-A, 0, C), w(-A, 0, -C), w(-A, o.rise, 0)], inside, o.color, [[0, 0], [o.sizeAcross, 0], [C, o.rise]])
  return f.toMesh(o.uvs)
}

/** A cone with flat sides (apex up), open at the bottom. */
export function coneMesh(o: { cx: number; cy: number; cz: number; radius: number; height: number; sides: number; color: V3; phase?: number }): MeshArrays {
  const f = new FaceBuilder()
  const apex: V3 = [o.cx, o.cy + o.height, o.cz]
  const inside: V3 = [o.cx, o.cy + o.height / 3, o.cz]
  const ring = (k: number): V3 => {
    const a = (k / o.sides) * Math.PI * 2 + (o.phase ?? 0)
    return [o.cx + Math.cos(a) * o.radius, o.cy, o.cz + Math.sin(a) * o.radius]
  }
  for (let k = 0; k < o.sides; k++) f.face([ring(k), ring(k + 1), apex], inside, o.color)
  return f.toMesh()
}

/** An open cylinder between two points with smooth radial normals. */
export function tubeMesh(a: V3, b: V3, radius: number, sides: number, color: V3): MeshArrays {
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
  const positions = new Float32Array(sides * 6)
  const normals = new Float32Array(sides * 6)
  const colors = new Float32Array(sides * 6)
  const indices = new Uint32Array(sides * 6)
  for (let k = 0; k < sides; k++) {
    const ang = (k / sides) * Math.PI * 2
    const c = Math.cos(ang)
    const s = Math.sin(ang)
    const n: V3 = [u[0] * c + v[0] * s, u[1] * c + v[1] * s, u[2] * c + v[2] * s]
    for (let end = 0; end < 2; end++) {
      const p = end ? b : a
      const o = (k * 2 + end) * 3
      positions.set([p[0] + n[0] * radius, p[1] + n[1] * radius, p[2] + n[2] * radius], o)
      normals.set(n, o)
      colors.set(color, o)
    }
    const i0 = k * 2
    const i1 = ((k + 1) % sides) * 2
    indices.set([i0, i1, i0 + 1, i1, i1 + 1, i0 + 1], k * 6)
  }
  return { positions, normals, colors, indices }
}

/** A low-poly ball: `rings` bands of `sides` flat faces, squashed in y by `squash`. */
export function blobMesh(o: { cx: number; cy: number; cz: number; radius: number; color: V3; sides?: number; rings?: number; squash?: number; phase?: number }): MeshArrays {
  const sides = o.sides ?? 7
  const rings = o.rings ?? 3
  const squash = o.squash ?? 1
  const inside: V3 = [o.cx, o.cy, o.cz]
  const f = new FaceBuilder()
  const pt = (ring: number, k: number): V3 => {
    const lat = -Math.PI / 2 + (ring / rings) * Math.PI
    const a = (k / sides) * Math.PI * 2 + (o.phase ?? 0)
    return [o.cx + Math.cos(a) * Math.cos(lat) * o.radius, o.cy + Math.sin(lat) * o.radius * squash, o.cz + Math.sin(a) * Math.cos(lat) * o.radius]
  }
  for (let r = 0; r < rings; r++) {
    for (let k = 0; k < sides; k++) {
      const [a, b, c, d] = [pt(r, k), pt(r, k + 1), pt(r + 1, k + 1), pt(r + 1, k)]
      if (r === 0) f.face([a, c, d], inside, o.color)
      else if (r === rings - 1) f.face([a, b, c], inside, o.color)
      else {
        f.face([a, b, c], inside, o.color)
        f.face([a, c, d], inside, o.color)
      }
    }
  }
  return f.toMesh()
}
