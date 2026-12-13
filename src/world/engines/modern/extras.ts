import type { ChunkLayout } from '../../layout'
import { boxMesh, clampLateral, EMPTY_MESH, mergeMeshes, ROAD_HALF_WIDTH_M, sectionDistances, type MeshArrays } from '../../meshArrays'
import { mixSeed, mulberry32 } from '../../rng'
import { roadAt, type RoadNode, type RoadPath } from '../../roadPath'
import { hexToLinearRgb } from './palette'
import { coneMesh, FaceBuilder, tubeMesh, type V3 } from './shapes'

export type ExtraKind = 'kerbs' | 'lamps' | 'trees' | 'railing'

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
      const lat = clampLateral(lateral * side, n.curvature)
      return { p: [n.x + Math.cos(n.headingRad) * lat, n.y + dy, n.z + Math.sin(n.headingRad) * lat], lat }
    }
    for (let k = 0; k < dists.length - 1; k++) {
      const [d0, d1] = [dists[k], dists[k + 1]]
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

function trees(path: RoadPath, layout: ChunkLayout, seed: number): ExtraPart {
  const b = new PartBuilder()
  const rng = mulberry32(mixSeed(seed, layout.index + 7919))
  const land = -layout.waterSide as 1 | -1
  let d = layout.fromM + 4 + rng() * 8
  while (d < layout.toM) {
    const gap = 12 + rng() * 8
    const lateralRoll = rng()
    const crownRoll = Math.floor(rng() * C.crowns.length)
    const here = d
    d += gap
    const building = layout.buildings.find((p) => here >= p.distanceM - TREE_RADIUS_M && here <= p.distanceM + p.lengthM + TREE_RADIUS_M)
    const setback = building ? building.setbackM : DEFAULT_SETBACK_M
    const lo = ROAD_HALF_WIDTH_M + TREE_CLEARANCE_M
    const hi = setback - TREE_CLEARANCE_M
    if (hi < lo) continue
    const lateral = land * (lo + lateralRoll * (hi - lo))
    const node = roadAt(path, here)
    const x = node.x + Math.cos(node.headingRad) * lateral
    const z = node.z + Math.sin(node.headingRad) * lateral
    const y = node.y - 0.05
    b.add(boxMesh({ cx: x, cy: y + 1, cz: z, sizeAlong: 0.3, sizeUp: 2, sizeAcross: 0.3, headingRad: node.headingRad, color: C.trunk }), node)
    b.add(coneMesh({ cx: x, cy: y + 1.6, cz: z, radius: TREE_RADIUS_M, height: 3.4, sides: 6, color: C.crowns[crownRoll] }), node)
  }
  return b.build()
}

function railing(path: RoadPath, layout: ChunkLayout): ExtraPart {
  const b = new PartBuilder()
  const edge = layout.strips.find((s) => s.kind === 'promenade')
  if (!edge) return emptyPart()
  const lateral = layout.waterSide * (Math.max(Math.abs(edge.innerM), Math.abs(edge.outerM)) - 0.15)
  const dists = sectionDistances(layout.fromM, layout.toM, 3)
  const y = (n: RoadNode) => n.y - 0.05
  for (let k = 0; k < dists.length; k++) {
    const node = roadAt(path, dists[k])
    const x = node.x + Math.cos(node.headingRad) * lateral
    const z = node.z + Math.sin(node.headingRad) * lateral
    b.add(boxMesh({ cx: x, cy: y(node) + RAILING_HEIGHT_M / 2, cz: z, sizeAlong: 0.08, sizeUp: RAILING_HEIGHT_M, sizeAcross: 0.08, headingRad: node.headingRad, color: C.rail }), node)
    if (k === dists.length - 1) continue
    // the top rail runs from one post top to the next, so it follows slopes and bends
    const next = roadAt(path, dists[k + 1])
    const top = (n: RoadNode): V3 => [
      n.x + Math.cos(n.headingRad) * lateral, y(n) + RAILING_HEIGHT_M, n.z + Math.sin(n.headingRad) * lateral,
    ]
    const mid = roadAt(path, (dists[k] + dists[k + 1]) / 2)
    b.add(tubeMesh(top(node), top(next), RAIL_RADIUS_M, 4, C.rail), mid)
  }
  return b.build()
}

/** Kerbs, lamp posts, trees and a railing for one chunk. Deterministic per seed and chunk; nothing inside the road. */
export function extrasForChunk(path: RoadPath, layout: ChunkLayout, seed: number): Extras {
  return { kerbs: kerbs(path, layout), lamps: lamps(path, layout), trees: trees(path, layout, seed), railing: railing(path, layout) }
}
