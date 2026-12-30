import type { ChunkLayout } from '../../../../layout'
import { boxMesh, buildStrip, clampLateral, EMPTY_MESH, mergeMeshes, ROAD_HALF_WIDTH_M, type MeshArrays } from '../../../../meshArrays'
import { mixSeed, mulberry32 } from '../../../../rng'
import { roadAt, type RoadNode, type RoadPath } from '../../../../roadPath'
import { hexToLinearRgb } from '../../palette'
import { blobMesh, FaceBuilder, tubeMesh, type V3 } from '../../shapes'

/** Where one prop stands: the road node it hangs off, and the axes of that node (along = (s, 0, -c), across = (c, 0, s)). */
export interface Site {
  node: RoadNode
  x: number
  y: number
  z: number
  s: number
  c: number
}

export function siteAt(path: RoadPath, distanceM: number, lateralM: number): Site {
  const node = roadAt(path, distanceM)
  const s = Math.sin(node.headingRad)
  const c = Math.cos(node.headingRad)
  return { node, x: node.x + c * lateralM, y: node.y - 0.05, z: node.z + s * lateralM, s, c }
}

/** Props that must not cross the inside of a bend (the strips clamp there): true when `lateralM` would be clamped. */
export function clampedAt(path: RoadPath, distanceM: number, lateralM: number): boolean {
  return clampLateral(lateralM, roadAt(path, distanceM)) !== lateralM
}

/** A box at (along, lateral) from the site, standing `y0` above the ground. */
export function sbox(site: Site, a: number, lat: number, y0: number, along: number, up: number, across: number, color: V3): MeshArrays {
  return boxMesh({
    cx: site.x + site.c * lat + site.s * a, cy: site.y + y0 + up / 2, cz: site.z + site.s * lat - site.c * a,
    sizeAlong: along, sizeUp: up, sizeAcross: across, headingRad: site.node.headingRad, color,
  })
}

export const spot = (site: Site, a: number, lat: number, y: number): V3 => [site.x + site.c * lat + site.s * a, site.y + y, site.z + site.s * lat - site.c * a]

/** Occupied stretches of road along one side: nothing is placed on top of anything else. */
export class Slots {
  private readonly spans: [number, number][] = []
  free(lo: number, hi: number): boolean {
    return !this.spans.some(([a, b]) => lo < b && hi > a)
  }
  reserve(lo: number, hi: number): void {
    this.spans.push([lo, hi])
  }
  tryReserve(centre: number, halfM: number, marginM = 0.8): boolean {
    const lo = centre - halfM - marginM
    const hi = centre + halfM + marginM
    if (!this.free(lo, hi)) return false
    this.reserve(lo, hi)
    return true
  }
}

// ---------------------------------------------------------------- crosswalks

export const CROSSWALK_LENGTH_M = 3
const CROSSWALK_STRIPE_M = 0.5
const CROSSWALK_PITCH_M = 1
const CROSSWALK_MAX_CURVATURE = 0.004

/** Start distances of the zebra crossings in a chunk: deterministic, only on near-straight road. */
export function crosswalkDistances(path: RoadPath, layout: ChunkLayout, seed: number): number[] {
  const rng = mulberry32(mixSeed(seed ^ 0xc205, layout.index))
  const out: number[] = []
  for (const base of [25, 115]) {
    const d = layout.fromM + base + rng() * 55
    const keep = rng() < 0.6
    if (!keep || d < layout.fromM + 8 || d + CROSSWALK_LENGTH_M > layout.toM - 8) continue
    const straight = [0, 1.5, 3].every((o) => Math.abs(roadAt(path, d + o).curvature) < CROSSWALK_MAX_CURVATURE)
    if (straight) out.push(d)
  }
  return out
}

/** Zebra stripes painted flush on the road (the one thing allowed on it): UVs like the dashes. */
export function crosswalkMesh(path: RoadPath, distances: readonly number[]): MeshArrays {
  const parts: MeshArrays[] = []
  const half = ROAD_HALF_WIDTH_M - 0.3
  for (const d of distances) {
    for (let lat = -half; lat + CROSSWALK_STRIPE_M <= half + 1e-9; lat += CROSSWALK_PITCH_M) {
      parts.push(buildStrip(path, d, d + CROSSWALK_LENGTH_M, { innerM: lat, outerM: lat + CROSSWALK_STRIPE_M, dyM: 0.03, uvs: true, reach: false }))
    }
  }
  return parts.length ? mergeMeshes(parts) : EMPTY_MESH
}

// ---------------------------------------------------------------- furniture

const col = hexToLinearRgb
const C = {
  wood: col(0x9a6b43),
  woodLight: col(0xc4915e),
  metal: col(0x39414f),
  steel: col(0xaab3c2),
  bin: col(0x3f7d5a),
  binLid: col(0x2c5a40),
  bollard: col(0x58606e),
  band: col(0xffd166),
  signs: [col(0x2f6fdb), col(0xe5483f), col(0xffd166)],
  white: col(0xf6f8fb),
  glass: col(0xbfe0f0),
  roof: col(0x4a6fa5),
  soil: col(0x6a4a34),
  flowers: [col(0xff6f91), col(0xffd166), col(0xffffff), col(0xb980f0), col(0xff9a4d)],
  bushes: [col(0x2f8f4e), col(0x3fae5a), col(0x58b868)],
  trunk: col(0xa07850),
  frond: [col(0x4fbf6a), col(0x39a85a)],
}

const bench = (site: Site, faces: 1 | -1): MeshArrays[] => {
  const back = -faces * 0.22 // the back is on the far side from where it faces
  return [
    sbox(site, 0, 0, 0.42, 1.6, 0.06, 0.46, C.wood),
    sbox(site, 0, back, 0.75, 1.6, 0.4, 0.06, C.woodLight),
    sbox(site, -0.65, 0, 0, 0.08, 0.42, 0.4, C.metal),
    sbox(site, 0.65, 0, 0, 0.08, 0.42, 0.4, C.metal),
  ]
}

const bin = (site: Site): MeshArrays[] => [sbox(site, 0, 0, 0, 0.45, 0.8, 0.45, C.bin), sbox(site, 0, 0, 0.8, 0.52, 0.08, 0.52, C.binLid)]

const bollards = (site: Site): MeshArrays[] =>
  [-1.4, 0, 1.4].flatMap((a) => [sbox(site, a, 0, 0, 0.2, 0.8, 0.2, C.bollard), sbox(site, a, 0, 0.55, 0.22, 0.1, 0.22, C.band)])

const rack = (site: Site): MeshArrays[] => {
  const parts: MeshArrays[] = []
  for (const a of [-0.75, -0.25, 0.25, 0.75]) {
    const l = spot(site, a, -0.3, 0)
    const r = spot(site, a, 0.3, 0)
    const lt = spot(site, a, -0.3, 0.75)
    const rt = spot(site, a, 0.3, 0.75)
    parts.push(tubeMesh(l, lt, 0.025, 4, C.steel), tubeMesh(lt, rt, 0.025, 4, C.steel), tubeMesh(r, rt, 0.025, 4, C.steel))
  }
  return parts
}

const sign = (site: Site, variant: number): MeshArrays[] => {
  const plate = C.signs[variant % C.signs.length]
  return [
    tubeMesh(spot(site, 0, 0, 0), spot(site, 0, 0, 2.3), 0.04, 4, C.metal),
    sbox(site, 0, 0.04, 1.75, 0.6, 0.6, 0.04, plate),
    sbox(site, 0, 0.07, 1.9, 0.34, 0.3, 0.03, C.white),
  ]
}

const shelter = (site: Site, land: 1 | -1): MeshArrays[] => {
  const back = land * 0.75
  return [
    sbox(site, 0, 0, 2.3, 3.2, 0.1, 1.7, C.roof),
    sbox(site, 0, back, 0.1, 3.0, 2.2, 0.06, C.glass),
    ...[-1.4, 1.4].flatMap((a) => [sbox(site, a, -land * 0.7, 0, 0.1, 2.3, 0.1, C.metal), sbox(site, a, back, 0, 0.1, 2.3, 0.1, C.metal)]),
    sbox(site, 0, back * 0.6, 0.45, 1.6, 0.06, 0.4, C.wood),
  ]
}

const palm = (site: Site, size: number, lean: number): MeshArrays[] => {
  const h = 4.2 + size * 1.2
  const base = spot(site, 0, 0, 0)
  const top = spot(site, lean * 0.5, lean * 0.2, h)
  const parts: MeshArrays[] = [tubeMesh(base, top, 0.12, 5, C.trunk)]
  const f = new FaceBuilder()
  const inside: V3 = [top[0], top[1] - 0.6, top[2]]
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * Math.PI * 2 + size
    const dx = Math.cos(a)
    const dz = Math.sin(a)
    const tip: V3 = [top[0] + dx * 1.7, top[1] - 0.55, top[2] + dz * 1.7]
    const l: V3 = [top[0] + dx * 0.7 - dz * 0.28, top[1] + 0.12, top[2] + dz * 0.7 + dx * 0.28]
    const r: V3 = [top[0] + dx * 0.7 + dz * 0.28, top[1] + 0.12, top[2] + dz * 0.7 - dx * 0.28]
    const color = C.frond[k % 2]
    f.face([top, l, tip, r], inside, color)
    f.face([top, r, tip, l], [top[0], top[1] + 2, top[2]], color) // the underside
  }
  parts.push(f.toMesh())
  return parts
}

export const bush = (site: Site, roll: number): MeshArrays[] => {
  const r = 0.5 + roll * 0.3
  const p = spot(site, 0, 0, r * 0.55)
  return [blobMesh({ cx: p[0], cy: p[1], cz: p[2], radius: r, squash: 0.75, color: C.bushes[Math.floor(roll * 9) % C.bushes.length] })]
}

const flowerBed = (site: Site, roll: number): MeshArrays[] => {
  const parts = [sbox(site, 0, 0, 0, 2.4, 0.22, 0.9, C.soil)]
  const rng = mulberry32(Math.floor(roll * 1e6))
  const color = C.flowers[Math.floor(roll * 7) % C.flowers.length]
  for (let i = 0; i < 9; i++) {
    const a = -1.0 + (i % 5) * 0.5
    const lat = -0.25 + Math.floor(i / 5) * 0.5 + (rng() - 0.5) * 0.1
    parts.push(sbox(site, a + (rng() - 0.5) * 0.15, lat, 0.22, 0.14, 0.14 + rng() * 0.08, 0.14, rng() < 0.7 ? color : C.flowers[Math.floor(rng() * C.flowers.length)]))
  }
  return parts
}

export const PROMENADE_LANE_M = { palm: 6.3, bench: 8.2, bin: 8.4, bollard: 9.3, rack: 7.0 }
export const VERGE_LANE_M = { sign: 4.6, bush: 5.1, bed: 5.1, shelter: 5.0 }

export interface Reserved {
  /** Tree sites (land side): distance and the room each takes along the road. */
  trees: readonly { d: number; halfM: number }[]
}

/**
 * Benches, bins, bollards, bike racks and palms on the promenade; signs, bushes, flower beds and the odd bus shelter
 * on the land verge. One slot list per side keeps them clear of each other, of the lamps, the trees and the crossings.
 * The rng is drawn in a fixed order, so a rejected spot never changes what the next one is.
 */
export function furnitureMeshes(path: RoadPath, layout: ChunkLayout, seed: number, crosswalks: readonly number[], reserved: Reserved, lampSpacingM: number): { furniture: { mesh: MeshArrays; node: RoadNode }[]; bedsAndBushes: { mesh: MeshArrays; node: RoadNode }[] } {
  const rng = mulberry32(mixSeed(seed ^ 0x51ed, layout.index))
  const water = layout.waterSide
  const land = -water as 1 | -1
  const promenade = layout.strips.find((x) => x.kind === 'promenade')
  const edge = promenade ? Math.max(Math.abs(promenade.innerM), Math.abs(promenade.outerM)) : 0
  const slots = { water: new Slots(), land: new Slots() }
  for (let k = Math.ceil(layout.fromM / lampSpacingM); k * lampSpacingM < layout.toM; k++) slots.water.reserve(k * lampSpacingM - 1.2, k * lampSpacingM + 1.2)
  for (const d of crosswalks) for (const side of [slots.water, slots.land]) side.reserve(d - 1.5, d + 4.5)
  for (const t of reserved.trees) slots.land.reserve(t.d - t.halfM, t.d + t.halfM)

  const furniture: { mesh: MeshArrays; node: RoadNode }[] = []
  const nature: { mesh: MeshArrays; node: RoadNode }[] = []
  let d = layout.fromM + 3
  while (d < layout.toM - 2) {
    const here = d
    d += 5 + rng() * 7
    const sideRoll = rng()
    const kindRoll = rng()
    const variant = rng()
    if (here < layout.fromM || here >= layout.toM) continue
    if (sideRoll < 0.5) {
      if (!promenade || edge < 9) continue
      const pick = kindRoll < 0.2 ? 'palm' : kindRoll < 0.52 ? 'bench' : kindRoll < 0.66 ? 'bin' : kindRoll < 0.82 ? 'bollard' : 'rack'
      const lane = PROMENADE_LANE_M[pick]
      const half = { palm: 1.8, bench: 1.0, bin: 0.4, bollard: 2.0, rack: 1.2 }[pick]
      const lateral = water * lane
      if (clampedAt(path, here, lateral) || !slots.water.tryReserve(here, half)) continue
      const site = siteAt(path, here, lateral)
      const parts =
        pick === 'palm' ? palm(site, variant, variant * 0.8 - 0.2) : pick === 'bench' ? bench(site, water) : pick === 'bin' ? bin(site) : pick === 'bollard' ? bollards(site) : rack(site)
      furniture.push({ mesh: mergeMeshes(parts), node: site.node })
    } else {
      const pick = kindRoll < 0.3 ? 'sign' : kindRoll < 0.62 ? 'bush' : kindRoll < 0.93 ? 'bed' : 'shelter'
      const lane = VERGE_LANE_M[pick]
      const half = { sign: 0.4, bush: 0.9, bed: 1.4, shelter: 2.2 }[pick]
      const lateral = land * lane
      if (clampedAt(path, here, lateral) || !slots.land.tryReserve(here, half, pick === 'shelter' ? 1.5 : 0.8)) continue
      const site = siteAt(path, here, lateral)
      if (pick === 'sign') furniture.push({ mesh: mergeMeshes(sign(site, Math.floor(variant * 3))), node: site.node })
      else if (pick === 'shelter') furniture.push({ mesh: mergeMeshes(shelter(site, land)), node: site.node })
      else nature.push({ mesh: mergeMeshes(pick === 'bush' ? bush(site, variant) : flowerBed(site, variant)), node: site.node })
    }
  }
  return { furniture, bedsAndBushes: nature }
}
