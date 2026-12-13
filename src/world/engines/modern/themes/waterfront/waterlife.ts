import type { ChunkLayout } from '../../../../layout'
import { boxMesh, mergeMeshes, type MeshArrays } from '../../../../meshArrays'
import { mixSeed, mulberry32 } from '../../../../rng'
import type { RoadNode, RoadPath } from '../../../../roadPath'
import { hexToLinearRgb } from '../../palette'
import { blobMesh, FaceBuilder, toWorld, tubeMesh, type Frame, type V3 } from '../../shapes'
import { clampedAt, siteAt, Slots } from './streetscape'

const col = hexToLinearRgb

/** A bobbing part reads `facade` as (phase, amplitude): phases from GULL_PHASE up flap quickly, the others bob on the water. */
export const GULL_PHASE = 100

const C = {
  hulls: [col(0xf4f6fa), col(0xe5483f), col(0x2f6fdb), col(0xffd166), col(0x2aa6a0)],
  trim: col(0x2b2f3a),
  deck: col(0xc9a77c),
  cabin: col(0xf4f6fa),
  glass: col(0x3d5a80),
  sail: col(0xfff7e6),
  mast: col(0x9aa3b2),
  buoyRed: col(0xe5483f),
  buoyWhite: col(0xf6f8fb),
  gull: col(0xf6f8fb),
  rocks: [col(0x8a8f99), col(0x757b86), col(0x9a9486)],
}

export const BOAT_OFFSET_M = 3.6 // from the quay wall to the boat's centre line
export const BOAT_HALF_BEAM_M = 1.2
export const ROCK_MAX_OFFSET_M = 1.3
export const ROCK_MAX_RADIUS_M = 0.8

function stamp(mesh: MeshArrays, phase: number, amp: number | ((i: number) => number)): MeshArrays {
  const n = mesh.positions.length / 3
  const facade = new Float32Array(n * 2)
  for (let i = 0; i < n; i++) {
    facade[i * 2] = phase
    facade[i * 2 + 1] = typeof amp === 'number' ? amp : amp(i)
  }
  return { ...mesh, facade }
}

/** Hull: pointed bow, flat stern, flat bottom. Local axes are boxMesh's (along, up, across). */
function hull(f: Frame, L: number, W: number, H: number, color: V3): MeshArrays {
  const w = (a: number, u: number, c: number) => toWorld(f, a, u, c)
  const inside = w(0, H / 2, 0)
  const b = new FaceBuilder()
  const sternTop = [w(-L / 2, H, -W / 2), w(-L / 2, H, W / 2)]
  const sternBot = [w(-L / 2, 0, -W * 0.34), w(-L / 2, 0, W * 0.34)]
  const midTop = [w(L * 0.18, H, -W / 2), w(L * 0.18, H, W / 2)]
  const midBot = [w(L * 0.18, 0, -W * 0.3), w(L * 0.18, 0, W * 0.3)]
  const bowTop = w(L / 2, H * 1.2, 0)
  const bowBot = w(L / 2, H * 0.25, 0)
  for (const k of [0, 1]) {
    b.face([sternTop[k], midTop[k], midBot[k]], inside, color)
    b.face([sternTop[k], midBot[k], sternBot[k]], inside, color)
    b.face([midTop[k], bowTop, bowBot], inside, color)
    b.face([midTop[k], bowBot, midBot[k]], inside, color)
  }
  b.face([sternTop[0], sternTop[1], sternBot[1]], inside, color)
  b.face([sternTop[0], sternBot[1], sternBot[0]], inside, color)
  b.face([sternBot[0], midBot[0], midBot[1]], inside, C.trim)
  b.face([sternBot[0], midBot[1], sternBot[1]], inside, C.trim)
  b.face([midBot[0], bowBot, midBot[1]], inside, C.trim)
  b.face([sternTop[0], sternTop[1], midTop[1], midTop[0]], w(0, -1, 0), C.deck) // deck
  b.face([midTop[0], midTop[1], bowTop], w(0, -1, 0), C.deck)
  return b.toMesh()
}

function boxAt(f: Frame, o: V3, sa: number, su: number, sc: number, color: V3): MeshArrays {
  return boxMesh({ cx: o[0], cy: o[1], cz: o[2], sizeAlong: sa, sizeUp: su, sizeAcross: sc, headingRad: f.headingRad, color })
}

/** A box standing on local (a, u, c). */
function boxLocal(f: Frame, a: number, u: number, c: number, sa: number, su: number, sc: number, color: V3): MeshArrays {
  return boxAt(f, toWorld(f, a, u + su / 2, c), sa, su, sc, color)
}

export type BoatType = 'dinghy' | 'cruiser' | 'sailboat'
export const BOAT_TYPES: BoatType[] = ['dinghy', 'cruiser', 'sailboat']
export const BOAT_LENGTH_M: Record<BoatType, number> = { dinghy: 4.2, cruiser: 7.5, sailboat: 8.5 }

function boat(f: Frame, type: BoatType, colorIndex: number): MeshArrays[] {
  const L = BOAT_LENGTH_M[type]
  const W = type === 'dinghy' ? 1.5 : 2.2
  const H = type === 'dinghy' ? 0.55 : 0.9
  const color = C.hulls[colorIndex % C.hulls.length]
  const parts = [hull(f, L, W, H, color)]
  const w = (a: number, u: number, c: number) => toWorld(f, a, u, c)
  if (type === 'dinghy') {
    parts.push(boxLocal(f, 0, H, 0, 0.1, 0.05, W * 0.8, C.deck))
  } else if (type === 'cruiser') {
    parts.push(boxLocal(f, -L * 0.1, H, 0, L * 0.4, 0.9, W * 0.7, C.cabin))
    parts.push(boxLocal(f, -L * 0.1, H + 0.45, 0, L * 0.41, 0.25, W * 0.72, C.glass))
    parts.push(boxLocal(f, -L * 0.1, H + 0.9, 0, L * 0.44, 0.07, W * 0.78, color))
  } else {
    parts.push(boxLocal(f, -L * 0.2, H, 0, L * 0.22, 0.35, W * 0.5, C.cabin))
    const base = w(L * 0.05, H, 0)
    parts.push(tubeMesh(base, [base[0], base[1] + 7, base[2]], 0.05, 4, C.mast))
    const sail = new FaceBuilder()
    const pts: V3[] = [w(L * 0.05 - 0.15, H + 0.6, 0), w(L * 0.05 - 0.15, H + 6.6, 0), w(-L * 0.38, H + 0.6, 0)]
    sail.face(pts, w(0, H + 3, 1), C.sail)
    sail.face(pts, w(0, H + 3, -1), C.sail)
    parts.push(sail.toMesh())
  }
  return parts
}

export interface WaterLife {
  /** Boats, buoys and gulls: everything the bob shader moves. */
  boats: { mesh: MeshArrays; node: RoadNode }[]
  rocks: { mesh: MeshArrays; node: RoadNode }[]
}

/**
 * Moored boats a few metres off the quay wall (static; their parts carry a bob phase for the shader), buoys further
 * out, gulls that flap in the shader, and rocks at the foot of the wall. Everything is on the water side beyond the quay.
 * The rng is drawn in a fixed order, so a rejected spot never changes what the next one is.
 */
export function waterLife(path: RoadPath, layout: ChunkLayout, seed: number): WaterLife {
  const promenade = layout.strips.find((s) => s.kind === 'promenade')
  const waterStrip = layout.strips.find((s) => s.kind === 'water')
  const out: WaterLife = { boats: [], rocks: [] }
  if (!promenade || !waterStrip) return out
  const side = layout.waterSide
  const edge = Math.max(Math.abs(promenade.innerM), Math.abs(promenade.outerM))
  const surface = waterStrip.dyM + 0.05 // siteAt() stands 0.05 below the road node
  const rng = mulberry32(mixSeed(seed ^ 0xb0a7, layout.index))

  const slots = new Slots()
  let d = layout.fromM + 4 + rng() * 14
  while (d < layout.toM - 10) {
    const type = BOAT_TYPES[Math.floor(rng() * BOAT_TYPES.length)]
    const colorIndex = Math.floor(rng() * C.hulls.length)
    const moored = rng() < 0.65
    const phase = rng() * 6.28
    const gap = 5 + rng() * 22
    const length = BOAT_LENGTH_M[type]
    const centre = d + length / 2
    d += length + gap
    if (!moored || centre + length / 2 > layout.toM - 1) continue
    const lateral = side * (edge + BOAT_OFFSET_M)
    if (clampedAt(path, centre, lateral) || !slots.tryReserve(centre, length / 2, 1)) continue
    const site = siteAt(path, centre, lateral)
    const frame: Frame = { cx: site.x, cy: site.y + surface - 0.35, cz: site.z, headingRad: site.node.headingRad }
    out.boats.push({ mesh: mergeMeshes(boat(frame, type, colorIndex).map((m) => stamp(m, phase, 0.05))), node: site.node })
  }

  for (let k = 0; k < 2; k++) { // buoys, well clear of the boats
    const at = layout.fromM + 20 + rng() * Math.max(0, layout.toM - layout.fromM - 40)
    const phase = rng() * 6.28
    const lateral = side * (edge + 9 + rng() * 6)
    if (!(at < layout.toM - 2) || clampedAt(path, at, lateral)) continue
    const site = siteAt(path, at, lateral)
    const y = site.y + surface
    const half = (cy: number, color: V3) => blobMesh({ cx: site.x, cy, cz: site.z, radius: 0.32, sides: 6, rings: 2, color })
    out.boats.push({
      mesh: mergeMeshes([stamp(half(y + 0.05, C.buoyRed), phase, 0.07), stamp(half(y + 0.4, C.buoyWhite), phase, 0.07)]),
      node: site.node,
    })
  }

  for (let k = 0; k < 3; k++) { // gulls: a body and two wings that flap
    const at = layout.fromM + 10 + rng() * Math.max(0, layout.toM - layout.fromM - 20)
    const lateral = side * (edge + 3 + rng() * 12)
    const height = 2.5 + rng() * 2.5
    const heading = rng() * Math.PI * 2
    const phase = GULL_PHASE + rng() * 6.28
    if (!(at < layout.toM - 1) || clampedAt(path, at, lateral)) continue
    const site = siteAt(path, at, lateral)
    const f: Frame = { cx: site.x, cy: site.y + surface + height, cz: site.z, headingRad: heading }
    const w = (a: number, u: number, c: number) => toWorld(f, a, u, c)
    const parts: MeshArrays[] = [stamp(boxAt(f, w(0, 0, 0), 0.4, 0.12, 0.14, C.gull), phase, 0.03)]
    for (const sgn of [-1, 1]) {
      const wing = new FaceBuilder()
      const tip = w(-0.05, 0.05, sgn * 0.7)
      const pts: V3[] = [w(0.12, 0.05, sgn * 0.06), w(-0.14, 0.05, sgn * 0.06), tip]
      wing.face(pts, w(0, -1, 0), C.gull)
      wing.face(pts, w(0, 1, 0), C.gull)
      const m = wing.toMesh()
      const isTip = (i: number) => Math.abs(m.positions[i * 3] - tip[0]) + Math.abs(m.positions[i * 3 + 2] - tip[2]) < 1e-4
      parts.push(stamp(m, phase, (i) => (isTip(i) ? 0.28 : 0.03)))
    }
    out.boats.push({ mesh: mergeMeshes(parts), node: site.node })
  }

  let r = layout.fromM + 1 + rng() * 6 // rocks at the foot of the wall
  while (r < layout.toM - 1) {
    const here = r
    const radius = 0.4 + rng() * (ROCK_MAX_RADIUS_M - 0.4)
    const offset = 0.3 + rng() * (ROCK_MAX_OFFSET_M - 0.3 - ROCK_MAX_RADIUS_M) + radius
    const color = C.rocks[Math.floor(rng() * C.rocks.length)]
    const keep = rng() < 0.55
    const phase = rng() * 6
    r += 3 + rng() * 9
    const lateral = side * (edge + offset)
    if (!keep || clampedAt(path, here, lateral)) continue
    const site = siteAt(path, here, lateral)
    out.rocks.push({
      mesh: blobMesh({ cx: site.x, cy: site.y + surface + radius * 0.15, cz: site.z, radius, sides: 6, rings: 3, squash: 0.6, phase, color }),
      node: site.node,
    })
  }
  return out
}
