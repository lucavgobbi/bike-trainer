import type { ChunkLayout } from '../../../../layout'
import { boxMesh, clampLateral, EMPTY_MESH, mergeMeshes, ROAD_HALF_WIDTH_M, sectionDistances, type MeshArrays } from '../../../../meshArrays'
import { mixSeed, mulberry32 } from '../../../../rng'
import { roadAt, type RoadNode, type RoadPath } from '../../../../roadPath'
import { hexToLinearRgb } from '../../palette'
import { blobMesh, coneMesh, FaceBuilder, tubeMesh, type V3 } from '../../shapes'
import { fillGaps } from '../roadsideGaps'
import { bush, clampedAt, crosswalkDistances, furnitureMeshes, siteAt } from './streetscape'
import { waterLife } from './waterlife'

/** `trees` also holds the verge's bushes and flower beds; `boats` holds buoys and gulls too (everything the bob shader moves). */
export type ExtraKind = 'kerbs' | 'lamps' | 'trees' | 'railing' | 'furniture' | 'rocks' | 'boats'

/** `lateralM` is the signed offset from the centreline of every vertex, by construction (for the tests). */
export interface ExtraPart {
  mesh: MeshArrays
  lateralM: Float32Array
}
export type Extras = Record<ExtraKind, ExtraPart>

export const KERB_HEIGHT_M = 0.15
export const KERB_WIDTH_M = 0.3
export const LAMP_SPACING_M = 30
export const LAMP_HEIGHT_M = 4.5
export const RAILING_HEIGHT_M = 1.0
export const TREE_CLEARANCE_M = 2
const TREE_RADIUS_M = 1.3
const DEFAULT_SETBACK_M = 10
const KERB_STEP_M = 5
export const RAIL_RADIUS_M = 0.03

const C = {
  kerb: hexToLinearRgb(0xdfe4ec),
  post: hexToLinearRgb(0x39414f),
  lampHead: hexToLinearRgb(0xffe9a8),
  rail: hexToLinearRgb(0xeef2f7),
  trunk: hexToLinearRgb(0x7b5a3c),
  crowns: [0x3fae5a, 0x57c26c, 0x2f9a56, 0x6ccf74].map(hexToLinearRgb),
}

const emptyPart = (): ExtraPart => ({ mesh: EMPTY_MESH, lateralM: new Float32Array(0) })

/** Lateral offset of each vertex of a mesh built around `node`. */
function lateralOf(mesh: MeshArrays, node: RoadNode): number[] {
  const out: number[] = []
  const c = Math.cos(node.headingRad)
  const s = Math.sin(node.headingRad)
  for (let i = 0; i < mesh.positions.length; i += 3) out.push((mesh.positions[i] - node.x) * c + (mesh.positions[i + 2] - node.z) * s)
  return out
}

class PartBuilder {
  private readonly meshes: MeshArrays[] = []
  private readonly lateral: number[] = []
  add(mesh: MeshArrays, node: RoadNode): void {
    this.meshes.push(mesh)
    this.lateral.push(...lateralOf(mesh, node))
  }
  addWith(mesh: MeshArrays, lateral: number[]): void {
    this.meshes.push(mesh)
    this.lateral.push(...lateral)
  }
  build(): ExtraPart {
    return this.meshes.length ? { mesh: mergeMeshes(this.meshes), lateralM: new Float32Array(this.lateral) } : emptyPart()
  }
}

/** True when only the reach (another part of the route nearby) clamps `lateralM`, not the inside of a bend. */
function reachClamped(path: RoadPath, distanceM: number, lateralM: number): boolean {
  const n = roadAt(path, distanceM)
  return clampLateral(lateralM, n) !== clampLateral(lateralM, n, { reach: false })
}

/** Kerb: top and the two walls, a section at a time so it follows slopes and bends. */
function kerbs(path: RoadPath, layout: ChunkLayout): ExtraPart {
  const b = new PartBuilder()
  const dists = sectionDistances(layout.fromM, layout.toM, KERB_STEP_M)
  for (const side of [1, -1] as const) {
    const inner = ROAD_HALF_WIDTH_M
    const outer = ROAD_HALF_WIDTH_M + KERB_WIDTH_M
    // clamped on the inside of a bend exactly like the road strips, so the kerb meets the road edge
    const point = (d: number, lateral: number, dy: number): { p: V3; lat: number } => {
      const n = roadAt(path, d)
      const lat = clampLateral(lateral * side, n)
      return { p: [n.x + Math.cos(n.headingRad) * lat, n.y + dy, n.z + Math.sin(n.headingRad) * lat], lat }
    }
    for (let k = 0; k < dists.length - 1; k++) {
      const [d0, d1] = [dists[k], dists[k + 1]]
      // where another part of the route trims the outer edge, the kerb would fold into a fin: skip it
      if ([d0, d1].some((d) => reachClamped(path, d, outer * side))) continue
      const f = new FaceBuilder()
      const lats: number[] = []
      const pts = (corners: [number, number, number][]) => corners.map(([d, l, dy]) => point(d, l, dy))
      const inside = point((d0 + d1) / 2, (inner + outer) / 2, KERB_HEIGHT_M / 2).p
      const quads: [number, number, number][][] = [
        [[d0, inner, KERB_HEIGHT_M], [d1, inner, KERB_HEIGHT_M], [d1, outer, KERB_HEIGHT_M], [d0, outer, KERB_HEIGHT_M]], // top
        [[d0, inner, 0], [d1, inner, 0], [d1, inner, KERB_HEIGHT_M], [d0, inner, KERB_HEIGHT_M]], // road side
        [[d0, outer, 0], [d1, outer, 0], [d1, outer, KERB_HEIGHT_M], [d0, outer, KERB_HEIGHT_M]], // far side
      ]
      for (const q of quads) {
        const ps = pts(q)
        f.face(ps.map((x) => x.p), inside, C.kerb)
        lats.push(...ps.map((x) => x.lat))
      }
      b.addWith(f.toMesh(), lats)
    }
  }
  return b.build()
}

function lamps(path: RoadPath, layout: ChunkLayout): ExtraPart {
  const b = new PartBuilder()
  const lateral = layout.waterSide * 5
  for (let k = Math.ceil(layout.fromM / LAMP_SPACING_M); k * LAMP_SPACING_M < layout.toM; k++) {
    if (clampedAt(path, k * LAMP_SPACING_M, lateral)) continue
    const node = roadAt(path, k * LAMP_SPACING_M)
    const x = node.x + Math.cos(node.headingRad) * lateral
    const z = node.z + Math.sin(node.headingRad) * lateral
    const y = node.y - 0.05
    const post = (cy: number, along: number, up: number, across: number, color: V3) =>
      boxMesh({ cx: x, cy: y + cy, cz: z, sizeAlong: along, sizeUp: up, sizeAcross: across, headingRad: node.headingRad, color })
    b.add(post(LAMP_HEIGHT_M / 2, 0.15, LAMP_HEIGHT_M, 0.15, C.post), node)
    b.add(post(LAMP_HEIGHT_M + 0.1, 0.5, 0.2, 0.5, C.lampHead), node)
  }
  return b.build()
}

interface TreeSite {
  d: number
  lateral: number
  species: 0 | 1 | 2
  size: number
  tint: number
  crown: number
}

/** Where the trees of a chunk stand (land side only). Rolls are all drawn before any rejection, so the stream never shifts. */
function treeSites(path: RoadPath, layout: ChunkLayout, seed: number, crossings: readonly number[]): TreeSite[] {
  const rng = mulberry32(mixSeed(seed, layout.index + 7919))
  const land = -layout.waterSide as 1 | -1
  const out: TreeSite[] = []
  let d = layout.fromM + 4 + rng() * 8
  while (d < layout.toM) {
    const gap = 12 + rng() * 8
    const lateralRoll = rng()
    const crown = Math.floor(rng() * C.crowns.length)
    const speciesRoll = rng()
    const size = rng()
    const tint = 0.88 + rng() * 0.24
    const here = d
    d += gap
    const building = layout.buildings.find((p) => here >= p.distanceM - TREE_RADIUS_M && here <= p.distanceM + p.lengthM + TREE_RADIUS_M)
    const setback = building ? building.setbackM : DEFAULT_SETBACK_M
    const lo = ROAD_HALF_WIDTH_M + TREE_CLEARANCE_M
    const hi = setback - TREE_CLEARANCE_M
    if (hi < lo || crossings.some((c) => here > c - 3.5 && here < c + 6)) continue // keep the landing of a crossing clear
    const lateral = land * (lo + lateralRoll * (hi - lo))
    if (clampLateral(lateral, roadAt(path, here)) !== lateral) continue // the inside of a bend
    out.push({ d: here, lateral, species: speciesRoll < 0.5 ? 0 : speciesRoll < 0.85 ? 1 : 2, size, tint, crown })
  }
  return out
}

const scaleColor = (c: V3, k: number): V3 => [Math.min(1, c[0] * k), Math.min(1, c[1] * k), Math.min(1, c[2] * k)]
const CONIFER: V3 = hexToLinearRgb(0x2c7a4b)

function treeParts(path: RoadPath, t: TreeSite): MeshArrays[] {
  const node = roadAt(path, t.d)
  const x = node.x + Math.cos(node.headingRad) * t.lateral
  const z = node.z + Math.sin(node.headingRad) * t.lateral
  const y = node.y - 0.05
  const trunk = (h: number) => boxMesh({ cx: x, cy: y + h / 2, cz: z, sizeAlong: 0.3, sizeUp: h, sizeAcross: 0.3, headingRad: node.headingRad, color: C.trunk })
  if (t.species === 0) { // round crown
    const h = 1.5 + t.size * 0.8
    const r = 0.95 + t.size * 0.35
    return [trunk(h), blobMesh({ cx: x, cy: y + h + r * 0.6, cz: z, radius: r, squash: 1.1, color: scaleColor(C.crowns[t.crown], t.tint) })]
  }
  if (t.species === 1) { // conifer: stacked cones
    const k = 0.85 + t.size * 0.35
    const color = scaleColor(CONIFER, t.tint)
    return [
      trunk(1.1),
      coneMesh({ cx: x, cy: y + 0.8, cz: z, radius: 1.25 * k, height: 1.9 * k, sides: 6, color }),
      coneMesh({ cx: x, cy: y + 1.9 * k, cz: z, radius: 1.0 * k, height: 1.8 * k, sides: 6, color }),
      coneMesh({ cx: x, cy: y + 3.0 * k, cz: z, radius: 0.7 * k, height: 1.6 * k, sides: 6, color }),
    ]
  }
  // the original single cone: a young tree
  return [trunk(2), coneMesh({ cx: x, cy: y + 1.6, cz: z, radius: TREE_RADIUS_M, height: 3.4, sides: 6, color: scaleColor(C.crowns[t.crown], t.tint) })]
}

/** Longer than the lamp spacing, so a lit promenade gets nothing extra. */
export const GAP_SLOT_M = 40
const GAP_TREE_M = 5.5
const GAP_BUSH_M = 4.7

/**
 * A tree (or, where another road leaves little room, a bush) on every stretch where a side has nothing tall: beside a
 * U-turn or a parallel street there is no space for buildings, lamps or palms. `standing` is what the chunk already has.
 */
export function gapTreesMesh(path: RoadPath, layout: ChunkLayout, seed: number, standing: readonly MeshArrays[]): MeshArrays {
  const crossings = crosswalkDistances(path, layout, seed)
  const parts = fillGaps(path, layout, seed, GAP_SLOT_M, standing, ({ distanceM: d, side, roomM, rand, clear }) => {
    const site = { d, lateral: side * GAP_TREE_M, species: (rand() < 0.5 ? 0 : 1) as 0 | 1, size: rand(), tint: 0.88 + rand() * 0.24, crown: Math.floor(rand() * C.crowns.length) }
    if (crossings.some((x) => d > x - 3.5 && d < x + 6)) return null // keep the landing of a crossing clear
    const room = GAP_TREE_M + 1.55 // the widest crown
    if (room <= roomM) return clear(GAP_TREE_M, 1.55) ? treeParts(path, site) : null
    if (GAP_BUSH_M + 0.8 > roomM || !clear(GAP_BUSH_M, 0.8)) return null
    return bush(siteAt(path, d, side * GAP_BUSH_M), site.size)
  }).flat()
  return parts.length ? mergeMeshes(parts) : EMPTY_MESH
}

function trees(path: RoadPath, sites: readonly TreeSite[], extra: { mesh: MeshArrays; node: RoadNode }[]): ExtraPart {
  const b = new PartBuilder()
  for (const t of sites) for (const m of treeParts(path, t)) b.add(m, roadAt(path, t.d))
  for (const e of extra) b.add(e.mesh, e.node)
  return b.build()
}

const railY = (n: RoadNode) => n.y - 0.05

function railing(path: RoadPath, layout: ChunkLayout): ExtraPart {
  const b = new PartBuilder()
  const edge = layout.strips.find((s) => s.kind === 'promenade')
  if (!edge) return emptyPart()
  const lateral = layout.waterSide * (Math.max(Math.abs(edge.innerM), Math.abs(edge.outerM)) - 0.15)
  const dists = sectionDistances(layout.fromM, layout.toM, 3)
  for (let k = 0; k < dists.length; k++) {
    if (clampedAt(path, dists[k], lateral)) continue
    const node = roadAt(path, dists[k])
    const x = node.x + Math.cos(node.headingRad) * lateral
    const z = node.z + Math.sin(node.headingRad) * lateral
    b.add(boxMesh({ cx: x, cy: railY(node) + RAILING_HEIGHT_M / 2, cz: z, sizeAlong: 0.08, sizeUp: RAILING_HEIGHT_M, sizeAcross: 0.08, headingRad: node.headingRad, color: C.rail }), node)
    if (k === dists.length - 1) continue
    // the top rail runs from one post top to the next, so it follows slopes and bends
    if (clampedAt(path, dists[k + 1], lateral)) continue
    const next = roadAt(path, dists[k + 1])
    const top = (n: RoadNode): V3 => [
      n.x + Math.cos(n.headingRad) * lateral, railY(n) + RAILING_HEIGHT_M, n.z + Math.sin(n.headingRad) * lateral,
    ]
    const mid = roadAt(path, (dists[k] + dists[k + 1]) / 2)
    b.add(tubeMesh(top(node), top(next), RAIL_RADIUS_M, 4, C.rail), mid)
  }
  return b.build()
}

function part(items: { mesh: MeshArrays; node: RoadNode }[]): ExtraPart {
  const b = new PartBuilder()
  for (const i of items) b.add(i.mesh, i.node)
  return b.build()
}

/** Kerbs, lamp posts, trees, a railing, street furniture, rocks and water life for one chunk. Deterministic per seed and chunk; nothing inside the road. */
export function extrasForChunk(path: RoadPath, layout: ChunkLayout, seed: number): Extras {
  const crossings = crosswalkDistances(path, layout, seed)
  const sites = treeSites(path, layout, seed, crossings)
  const reserved = { trees: sites.map((t) => ({ d: t.d, halfM: t.species === 2 ? 1.8 : 2.2 })) }
  const street = furnitureMeshes(path, layout, seed, crossings, reserved, LAMP_SPACING_M)
  const life = waterLife(path, layout, seed)
  return {
    kerbs: kerbs(path, layout),
    lamps: lamps(path, layout),
    trees: trees(path, sites, street.bedsAndBushes),
    railing: railing(path, layout),
    furniture: part(street.furniture),
    rocks: part(life.rocks),
    boats: part(life.boats),
  }
}
