import type { ChunkLayout } from '../../../../layout'
import { buildStrip, clampLateral, EMPTY_MESH, mergeMeshes, type MeshArrays } from '../../../../meshArrays'
import { roadAt, type RoadPath } from '../../../../roadPath'
import { hexToLinearRgb } from '../../palette'
import type { V3 } from '../../shapes'
import { inFarm, type Farm } from './farm'
import { COUNTRYSIDE_COLORS as K } from './palette'
import { colored, FIELD_DY_M, lbox, rngFor, spotAt, frameOf, taperedBar } from './geometry'

/** Where the fields start, measured from the centre line: the road edge plus a grass verge. */
export const VERGE_M = 6
const FAR_FIELD_M = 330
/** Pastures in the first three bands (the nearest ~120 m) are fenced and hold animals. */
export const HERD_BANDS = 3
export const FENCE_POST_STEP_M = 6
const HEDGE_STEP_M = 10
export const HEDGE_HEIGHT_M = 1.4

export type FieldKind = 'wheat' | 'plough' | 'pasture' | 'lavender' | 'rapeseed' | 'orchard'

export interface Band {
  index: number
  /** Distances from the centre line, positive; the side decides the sign. */
  innerM: number
  outerM: number
  cellM: number
  offsetM: number
}

export interface Field {
  side: 1 | -1
  band: number
  cell: number
  /** The whole cell (a chunk draws the part of it that falls inside). */
  fromM: number
  toM: number
  innerM: number
  outerM: number
  kind: FieldKind
  color: V3
  /** Fenced pasture: holds animals. */
  fenced: boolean
}

const KINDS: { kind: FieldKind; w: number; near: number }[] = [
  { kind: 'wheat', w: 0.27, near: 0.22 },
  { kind: 'plough', w: 0.2, near: 0.12 },
  { kind: 'pasture', w: 0.25, near: 0.4 },
  { kind: 'lavender', w: 0.08, near: 0.08 },
  { kind: 'rapeseed', w: 0.12, near: 0.1 },
  { kind: 'orchard', w: 0.08, near: 0.08 },
]
const BASE_COLOR: Record<FieldKind, number> = {
  wheat: K.wheat, plough: K.plough, pasture: K.pasture, lavender: K.lavender, rapeseed: K.rapeseed, orchard: K.orchard,
}

/**
 * The whole farmland of one route: lateral bands per side (from the seed alone) cut into cells along the road. Every
 * answer depends on the seed and the position only, never on which chunk asks, so chunks agree on every field.
 */
export class FieldMap {
  readonly seed: number
  readonly bands: [Band[], Band[]]

  constructor(seed: number) {
    this.seed = seed
    this.bands = [this.makeBands(1), this.makeBands(-1)]
  }

  private makeBands(side: 1 | -1): Band[] {
    const rand = rngFor(this.seed, 9001, side)
    const out: Band[] = []
    let edge = VERGE_M
    while (edge < FAR_FIELD_M) {
      const width = 26 + rand() * 34
      const cellM = 70 + Math.floor(rand() * 4) * 25
      out.push({ index: out.length, innerM: edge, outerM: Math.min(edge + width, FAR_FIELD_M), cellM, offsetM: rand() * cellM })
      edge += width
    }
    return out
  }

  bandsOf(side: 1 | -1): Band[] {
    return this.bands[side === 1 ? 0 : 1]
  }

  field(side: 1 | -1, bandIndex: number, cell: number): Field {
    const band = this.bandsOf(side)[bandIndex]
    const rand = rngFor(this.seed, 9100 + (side === 1 ? 0 : 1), bandIndex, cell)
    const near = bandIndex < HERD_BANDS
    let r = rand()
    let kind: FieldKind = 'wheat'
    for (const k of KINDS) {
      const w = near ? k.near : k.w
      if (r < w) {
        kind = k.kind
        break
      }
      r -= w
    }
    const tone = 0.9 + rand() * 0.2
    const [cr, cg, cb] = hexToLinearRgb(BASE_COLOR[kind])
    const fromM = band.offsetM + cell * band.cellM
    return {
      side, band: bandIndex, cell, fromM, toM: fromM + band.cellM, innerM: band.innerM, outerM: band.outerM, kind,
      color: [cr * tone, cg * tone, cb * tone],
      fenced: kind === 'pasture' && bandIndex < HERD_BANDS,
    }
  }

  fieldAt(side: 1 | -1, bandIndex: number, distanceM: number): Field {
    const band = this.bandsOf(side)[bandIndex]
    return this.field(side, bandIndex, Math.floor((distanceM - band.offsetM) / band.cellM))
  }

  /** Every field of one side that overlaps [fromM, toM). */
  fieldsIn(side: 1 | -1, fromM: number, toM: number): Field[] {
    const out: Field[] = []
    for (const band of this.bandsOf(side)) {
      for (let cell = Math.floor((fromM - band.offsetM) / band.cellM); band.offsetM + cell * band.cellM < toM; cell++) {
        if (band.offsetM + (cell + 1) * band.cellM > fromM) out.push(this.field(side, band.index, cell))
      }
    }
    return out
  }
}

const maps = new WeakMap<object, FieldMap>()
/** One FieldMap per route seed and path (building it is cheap, but chunks ask often). */
export function fieldMapFor(path: RoadPath, seed: number): FieldMap {
  let m = maps.get(path)
  if (!m || m.seed !== seed) {
    m = new FieldMap(seed)
    maps.set(path, m)
  }
  return m
}

/** The patchwork: one strip per field, tinted by crop, over the far ground. Row texture UVs (metres / 10). */
export function fieldsMesh(path: RoadPath, layout: ChunkLayout, map: FieldMap): MeshArrays {
  const parts: MeshArrays[] = []
  for (const side of [1, -1] as const) {
    for (const f of map.fieldsIn(side, layout.fromM, layout.toM)) {
      const from = Math.max(f.fromM, layout.fromM)
      const to = Math.min(f.toM, layout.toM)
      if (!(to > from)) continue
      const [lo, hi] = [f.innerM * side, f.outerM * side].sort((a, b) => a - b)
      parts.push(colored(buildStrip(path, from, to, { innerM: lo, outerM: hi, dyM: FIELD_DY_M, uvs: true }), f.color))
    }
  }
  return parts.length ? mergeMeshes(parts) : EMPTY_MESH
}

const HEDGE_COLORS = K.hedge.map(hexToLinearRgb)

/**
 * Hedgerows on the field boundaries (the lines along the road, and the cross lines of cells that are not fenced), and
 * a broken one along the verge. A segment that would be clamped on the inside of a bend, or lies in a farm yard or on
 * its track, is left out.
 */
export function hedgesMesh(path: RoadPath, layout: ChunkLayout, map: FieldMap, farms: readonly Farm[]): MeshArrays {
  const parts: MeshArrays[] = []
  for (const side of [1, -1] as const) {
    const bands = map.bandsOf(side)
    // lines along the road: edge e lies between band e - 1 and band e
    for (let e = 0; e <= bands.length; e++) {
      const lateral = (e === bands.length ? bands[e - 1].outerM : bands[e].innerM) * side
      for (let k = Math.ceil(layout.fromM / HEDGE_STEP_M); k * HEDGE_STEP_M < layout.toM; k++) {
        const d = (k + 0.5) * HEDGE_STEP_M
        if (d >= path.lengthM) break
        const rand = rngFor(map.seed, 9200 + (side === 1 ? 0 : 1), e, k)
        const run = rngFor(map.seed, 9300 + (side === 1 ? 0 : 1), e, Math.floor(k / 8))() // a run of 64 m is hedged or open
        const roll = rand()
        const h = HEDGE_HEIGHT_M * (0.8 + 0.5 * rand())
        const colour = HEDGE_COLORS[Math.floor(rand() * HEDGE_COLORS.length)]
        if (run > (e === 0 ? 0.45 : 0.6)) continue
        const inner = e > 0 ? map.fieldAt(side, e - 1, d) : null
        const outer = e < bands.length ? map.fieldAt(side, e, d) : null
        if (inner?.fenced || outer?.fenced) continue // a fence stands there instead
        if (inFarm(farms, d, lateral, 2)) continue
        const node = roadAt(path, d)
        if (clampLateral(lateral, node.curvature) !== lateral) continue
        // a bar between the ground at both ends of the segment, so it follows a grade instead of floating or sinking
        const reach = HEDGE_STEP_M / 2 + 0.15
        const p0 = spotAt(path, d - reach, lateral)
        const p1 = spotAt(path, d + reach, lateral)
        const w = 1.1 + roll * 0.4
        parts.push(taperedBar([p0.x, p0.y + h / 2, p0.z], [p1.x, p1.y + h / 2, p1.z], [0, 1, 0], h, w, h, w, colour))
      }
    }
    // cross lines: at a cell's start, across its band, where neither side is a fenced pasture
    for (const band of bands) {
      for (let cell = Math.floor((layout.fromM - band.offsetM) / band.cellM) + 1; band.offsetM + cell * band.cellM < layout.toM; cell++) {
        const d = band.offsetM + cell * band.cellM
        if (d < layout.fromM || d >= path.lengthM) continue
        if (rngFor(map.seed, 9400 + (side === 1 ? 0 : 1), band.index, cell)() > 0.5) continue
        if (map.fieldAt(side, band.index, d - 0.01).fenced || map.fieldAt(side, band.index, d + 0.01).fenced) continue
        const mid = ((band.innerM + band.outerM) / 2) * side
        const width = band.outerM - band.innerM
        const node = roadAt(path, d)
        if (clampLateral(band.innerM * side, node.curvature) !== band.innerM * side) continue
        if (inFarm(farms, d, mid, band.outerM - band.innerM)) continue
        const sp = spotAt(path, d, mid)
        parts.push(lbox(frameOf(sp), 0, 0.55, 0, 1.1, 1.1, width, HEDGE_COLORS[(band.index + cell) % HEDGE_COLORS.length]))
      }
    }
  }
  return parts.length ? mergeMeshes(parts) : EMPTY_MESH
}
