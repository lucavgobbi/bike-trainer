import type { ChunkLayout } from '../../../../layout'
import { clampLateral, EMPTY_MESH, mergeMeshes, type MeshArrays } from '../../../../meshArrays'
import { roadAt, type RoadPath } from '../../../../roadPath'
import { hexToLinearRgb } from '../../palette'
import { blobMesh, coneMesh, tubeMesh, type V3 } from '../../shapes'
import { inFarm, type Farm } from './farm'
import { VERGE_M, type FieldMap } from './fields'
import { frameOf, lbox, rngFor, spotAt } from './geometry'
import { COUNTRYSIDE_COLORS as K } from './palette'
import { fillGaps } from '../roadsideGaps'

export const POLE_SPACING_M = 45
export const POLE_LATERAL_M = 5
export const POLE_HEIGHT_M = 7.4
const WIRE_SAG_M = 0.9
const WIRE_OFFSETS_M = [-0.7, 0, 0.7]

const c = (hex: number): V3 => hexToLinearRgb(hex)

/** The telegraph line stands on one side of the road for the whole route. */
export const poleSide = (seed: number): 1 | -1 => (seed & 2 ? 1 : -1)

/** The span from pole k to pole k + 1 is strung only when both poles can stand (off the farm track) and the wire stays on the strip. */
function spanStrung(path: RoadPath, seed: number, farms: readonly Farm[], k: number): boolean {
  const side = poleSide(seed)
  const lateral = side * POLE_LATERAL_M
  const d = k * POLE_SPACING_M
  if (k < 0 || d + POLE_SPACING_M > path.lengthM) return false
  if (inFarm(farms, d, lateral, 3.6) || inFarm(farms, d + POLE_SPACING_M, lateral, 3.6)) return false // the track, and the mailbox by it
  const wire = lateral + 0.7 * side
  return [0, 0.25, 0.5, 0.75, 1].every((t) => clampLateral(wire, roadAt(path, d + POLE_SPACING_M * t)) === wire)
}

/**
 * Telegraph poles along the verge with three sagging wires between each pair, and a road sign now and then. `farms`
 * must include the farms of the neighbouring chunks too: a span reaches into the next chunk, and both chunks must
 * agree on whether its far pole stands.
 */
export function roadsideMesh(path: RoadPath, layout: ChunkLayout, seed: number, farms: readonly Farm[]): MeshArrays {
  const parts: MeshArrays[] = []
  const side = poleSide(seed)
  const lateral = side * POLE_LATERAL_M
  const clamped = (d: number, lat: number) => clampLateral(lat, roadAt(path, d)) !== lat
  const spanOk = (k: number) => spanStrung(path, seed, farms, k)
  for (let k = Math.ceil(layout.fromM / POLE_SPACING_M); k * POLE_SPACING_M < layout.toM; k++) {
    const d = k * POLE_SPACING_M
    const strung = spanOk(k)
    if (!strung && !spanOk(k - 1)) continue // a pole stands only as the end of a span: no wire ends in mid-air
    const here = spotAt(path, d, lateral)
    parts.push(lbox(frameOf(here), 0, POLE_HEIGHT_M / 2, 0, 0.22, POLE_HEIGHT_M, 0.22, c(K.post)))
    parts.push(lbox(frameOf(here), 0, POLE_HEIGHT_M - 0.3, 0, 0.14, 0.14, 1.9, c(K.post)))
    if (!strung) continue
    for (const off of WIRE_OFFSETS_M) {
      // the wire follows the road between the poles (it is strung along the verge, not straight across a bend)
      const point = (t: number): V3 => {
        const s = spotAt(path, d + POLE_SPACING_M * t, lateral + off)
        return [s.x, s.y + POLE_HEIGHT_M - 0.15 - WIRE_SAG_M * 4 * t * (1 - t), s.z]
      }
      let prev = point(0)
      for (let i = 1; i <= 4; i++) {
        const p = point(i / 4)
        parts.push(tubeMesh(prev, p, 0.025, 3, c(K.wire)))
        prev = p
      }
    }
  }
  // a road sign on the verge, on the side without the poles
  const rand = rngFor(seed, 9700, layout.index)
  const present = rand() < 0.7
  const at = layout.fromM + 12 + rand() * Math.max(0, layout.toM - layout.fromM - 24)
  if (present && at < path.lengthM && !clamped(at, -lateral) && !inFarm(farms, at, -lateral, 6)) {
    const f = frameOf(spotAt(path, at, -side * 4.6))
    parts.push(lbox(f, 0, 1.1, 0, 0.1, 2.2, 0.1, c(K.post)))
    parts.push(lbox(f, -0.04, 2.4, 0, 0.06, 1.0, 1.0, c(K.wire)))
    parts.push(lbox(f, -0.08, 2.4, 0, 0.06, 0.84, 0.84, c(K.sign)))
  }
  return parts.length ? mergeMeshes(parts) : EMPTY_MESH
}

const CROWNS = K.crowns.map(hexToLinearRgb)

/** One tree at a ground spot: kind 0 = round oak, 1 = poplar, 2 = small orchard tree (maybe in blossom). */
function tree(path: RoadPath, d: number, lat: number, kind: number, pick: number): MeshArrays[] {
  const sp = spotAt(path, d, lat)
  const f = frameOf(sp)
  const crown = CROWNS[Math.floor(pick * CROWNS.length) % CROWNS.length]
  if (kind === 1) {
    return [lbox(f, 0, 0.8, 0, 0.3, 1.6, 0.3, c(K.trunk)), coneMesh({ cx: sp.x, cy: sp.y + 1.2, cz: sp.z, radius: 1.5, height: 9, sides: 6, color: crown })]
  }
  if (kind === 2) {
    const color = pick > 0.7 ? c(K.blossom) : crown
    return [lbox(f, 0, 0.7, 0, 0.22, 1.4, 0.22, c(K.trunk)), blobMesh({ cx: sp.x, cy: sp.y + 2.1, cz: sp.z, radius: 1.4, color, sides: 6, rings: 3, squash: 0.85, phase: pick * 6 })]
  }
  return [
    lbox(f, 0, 1.2, 0, 0.5, 2.4, 0.5, c(K.trunk)),
    blobMesh({ cx: sp.x, cy: sp.y + 4.2, cz: sp.z, radius: 2.8, color: crown, sides: 7, rings: 3, squash: 0.9, phase: pick * 6 }),
  ]
}

export const ORCHARD_SPACING = { alongM: 9, acrossM: 8 }

/** Orchard trees in rows inside orchard fields, and trees standing alone in the fields (never in a farm yard or a fenced pasture). */
export function treesMesh(path: RoadPath, layout: ChunkLayout, map: FieldMap, farms: readonly Farm[]): MeshArrays {
  const parts: MeshArrays[] = []
  const clamped = (d: number, lat: number) => clampLateral(lat, roadAt(path, d)) !== lat
  for (const side of [1, -1] as const) {
    for (const f of map.fieldsIn(side, layout.fromM - 1, layout.toM + 1)) {
      if (f.kind !== 'orchard' || f.band > 5) continue
      const rows = Math.floor((f.outerM - f.innerM - 6) / ORCHARD_SPACING.acrossM) + 1
      for (let i = 0; f.fromM + 3 + i * ORCHARD_SPACING.alongM < f.toM - 3; i++) {
        const d = f.fromM + 3 + i * ORCHARD_SPACING.alongM
        if (d < layout.fromM || d >= layout.toM || d >= path.lengthM) continue
        for (let j = 0; j < rows; j++) {
          const lat = side * (f.innerM + 3 + j * ORCHARD_SPACING.acrossM)
          if (clamped(d, lat) || inFarm(farms, d, lat, 4)) continue
          parts.push(...tree(path, d, lat, 2, rngFor(map.seed, 9750, side, f.band, i * 31 + j)()))
        }
      }
    }
  }
  const rand = rngFor(map.seed, 9800, layout.index)
  const len = Math.min(layout.toM, path.lengthM) - layout.fromM
  for (let i = 0; i < 12; i++) {
    // all draws happen whether or not the spot is used, so a rejected one never shifts the next
    const d = layout.fromM + rand() * len
    const side = rand() < 0.5 ? 1 : -1
    const lat = side * (VERGE_M + 3 + rand() * rand() * 140)
    const kind = rand() < 0.7 ? 0 : 1
    const pick = rand()
    if (clamped(d, lat) || inFarm(farms, d, lat, 8)) continue
    const bandIndex = map.bandsOf(side).findIndex((b) => Math.abs(lat) >= b.innerM && Math.abs(lat) < b.outerM)
    if (bandIndex < 0) continue
    const field = map.fieldAt(side, bandIndex, d)
    if (field.fenced || field.kind === 'orchard') continue
    const band = map.bandsOf(side)[bandIndex]
    if (Math.abs(lat) - band.innerM < 3 || band.outerM - Math.abs(lat) < 3) continue // not in a hedge on the field edge
    parts.push(...tree(path, d, lat, kind, pick))
  }
  return parts.length ? mergeMeshes(parts) : EMPTY_MESH
}

/** A side never goes more than two of these without something tall. */
export const GAP_SLOT_M = 25
const GAP_POPLAR_M = 5.3
const GAP_BUSH_M = 4.7

/**
 * A tree (or, where another road leaves little room, a bush) on every stretch where a side has nothing tall: an oak
 * out in the field when it fits there, else a poplar on the verge. `standing` is everything the chunk already has;
 * `farms` must include the neighbouring chunks' (as for roadsideMesh), because a wire may come in from the last chunk.
 */
export function gapTreesMesh(path: RoadPath, layout: ChunkLayout, map: FieldMap, farms: readonly Farm[], standing: readonly MeshArrays[]): MeshArrays {
  const parts = fillGaps(path, layout, map.seed, GAP_SLOT_M, standing, ({ distanceM: d, side, roomM, rand, clear }) => {
    if (side === poleSide(map.seed) && spanStrung(path, map.seed, farms, Math.floor(d / POLE_SPACING_M))) return null // under the wires
    const out = VERGE_M + 3 + rand() * 14
    const pick = rand()
    // only the trunk needs clear ground: a crown may overhang a hedge or a fence
    const fits = (offsetM: number, radiusM: number, farmMarginM: number) =>
      offsetM + radiusM <= roomM && clear(offsetM, 0.6) && !inFarm(farms, d, side * offsetM, farmMarginM)
    const band = map.bandsOf(side).find((b) => out - b.innerM >= 3 && b.outerM - out >= 3)
    if (band && fits(out, 2.8, 8)) {
      const field = map.fieldAt(side, band.index, d)
      if (!field.fenced && field.kind !== 'orchard') return tree(path, d, side * out, 0, pick)
    }
    if (fits(GAP_POPLAR_M, 1.5, 3)) return tree(path, d, side * GAP_POPLAR_M, 1, pick)
    if (roomM >= GAP_POPLAR_M + 1.5 || !fits(GAP_BUSH_M, 0.7, 3)) return null
    const sp = spotAt(path, d, side * GAP_BUSH_M)
    return [blobMesh({ cx: sp.x, cy: sp.y + 0.4, cz: sp.z, radius: 0.7, color: CROWNS[Math.floor(pick * CROWNS.length)], sides: 6, rings: 3, squash: 0.85, phase: pick * 6 })]
  }).flat()
  return parts.length ? mergeMeshes(parts) : EMPTY_MESH
}
