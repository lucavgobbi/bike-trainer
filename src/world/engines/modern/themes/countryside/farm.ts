import type { ChunkLayout } from '../../../../layout'
import { buildStrip, EMPTY_MESH, mergeMeshes, ROAD_HALF_WIDTH_M, type MeshArrays } from '../../../../meshArrays'
import { roadAt, type RoadPath } from '../../../../roadPath'
import { hexToLinearRgb } from '../../palette'
import { coneMesh, gableRoofMesh, toWorld, type Frame, type V3 } from '../../shapes'
import type { FieldMap } from './fields'
import { colored, frameOf, frustum, groundAtWorld, lbox, profilePrism, rngFor, spotAt } from './geometry'
import { COUNTRYSIDE_COLORS as K } from './palette'

/** One farmstead: a yard of YARD_ALONG_M x YARD_ACROSS_M centred `setbackM` from the road, reached by a gravel track. */
export interface Farm {
  distanceM: number
  side: 1 | -1
  setbackM: number
}

export const YARD_ALONG_M = 44
export const YARD_ACROSS_M = 34
const TRACK_WIDTH_M = 3.6
/** The yard and track gravel lies this far above the road's height (the fields are a hair lower). */
export const YARD_DY_M = 0.02

const c = (hex: number): V3 => hexToLinearRgb(hex)

/**
 * At most one farmstead per chunk, set well back from the road and clear of the chunk's ends (so no chunk ever needs
 * its neighbour's farm). Three candidate spots are drawn in a fixed order; the first that is not on the inside of a
 * bend and does not sit on a fenced pasture or an orchard is used.
 */
export function farmsIn(path: RoadPath, layout: ChunkLayout, map: FieldMap): readonly Farm[] {
  let cache = farmCache.get(map)
  if (!cache || cache.path !== path) farmCache.set(map, (cache = { path, byChunk: new Map() }))
  let farms = cache.byChunk.get(layout.index)
  if (!farms) cache.byChunk.set(layout.index, (farms = pickFarms(path, layout, map)))
  return farms
}

/** A chunk's farm is asked for by its neighbours too (the poles), so each is worked out once per route. */
const farmCache = new WeakMap<FieldMap, { path: RoadPath; byChunk: Map<number, Farm[]> }>()

function pickFarms(path: RoadPath, layout: ChunkLayout, map: FieldMap): Farm[] {
  const len = Math.min(layout.toM, path.lengthM) - layout.fromM
  const rand = rngFor(map.seed, 9600, layout.index)
  const present = rand() < 0.65
  const out: Farm[] = []
  const candidates = [0, 1, 2].map(() => ({ at: rand(), side: (rand() < 0.5 ? 1 : -1) as 1 | -1, setback: 30 + rand() * 12 }))
  if (!present || len < 120) return out
  for (const cand of candidates) {
    const d = layout.fromM + 32 + cand.at * (len - 64)
    const kappa = Math.max(...[-24, 0, 24].map((o) => Math.abs(roadAt(path, d + o).curvature)))
    const signed = roadAt(path, d).curvature
    const inside = Math.sign(signed) === cand.side && kappa * (cand.setback + YARD_ACROSS_M / 2) > 0.8
    if (inside) continue
    const lo = cand.setback - YARD_ACROSS_M / 2
    const hi = cand.setback + YARD_ACROSS_M / 2
    const blocked = map
      .fieldsIn(cand.side, d - YARD_ALONG_M / 2, d + YARD_ALONG_M / 2)
      .some((f) => (f.fenced || f.kind === 'orchard') && f.outerM > lo && f.innerM < hi)
    if (blocked) continue
    out.push({ distanceM: d, side: cand.side, setbackM: cand.setback })
    break
  }
  return out
}

/** True when a point `lateralM` out at `distanceM` lies inside a farm's yard or on its track. */
export function inFarm(farms: readonly Farm[], distanceM: number, lateralM: number, marginM = 0): boolean {
  return farms.some((f) => {
    if (Math.sign(lateralM) !== f.side) return false
    const l = Math.abs(lateralM)
    const along = Math.abs(distanceM - f.distanceM)
    const inYard = along < YARD_ALONG_M / 2 + marginM && l > f.setbackM - YARD_ACROSS_M / 2 - marginM && l < f.setbackM + YARD_ACROSS_M / 2 + marginM
    const onTrack = along < TRACK_WIDTH_M / 2 + marginM && l < f.setbackM
    return inYard || onTrack
  })
}

export interface FarmMeshes {
  /** Barn, house and silos (outlined). */
  buildings: MeshArrays
  /** Yard, track, tractor, bales, mailbox. */
  props: MeshArrays
}

function farmParts(path: RoadPath, farm: Farm): { buildings: MeshArrays[]; props: MeshArrays[] } {
  const s = farm.side
  const d0 = farm.distanceM
  const sp = spotAt(path, d0, s * farm.setbackM)
  const f = frameOf(sp)
  /** Ground height at a spot of the yard, read where the spot really is (not on the tangent), so it matches the strips. */
  const ground = (a: number, across: number): number => {
    const [x, , z] = toWorld(f, a, 0, across * s)
    return groundAtWorld(path, x, z, d0 + a)
  }
  const at = (a: number, up: number, across: number, baseY = ground(a, across)): Frame => {
    const [cx, , cz] = toWorld(f, a, 0, across * s)
    return { cx, cy: baseY + up, cz, headingRad: f.headingRad }
  }
  const buildings: MeshArrays[] = []
  const props: MeshArrays[] = []
  /** Lowest and highest ground under a `lenA` x `lenC` footprint centred at (a, across): its corners and centre. */
  const spread = (a: number, across: number, lenA: number, lenC: number): { lo: number; hi: number } => {
    const ys = [[0, 0], [-1, -1], [-1, 1], [1, -1], [1, 1]].map(([i, j]) => ground(a + (i * lenA) / 2, across + (j * lenC) / 2))
    return { lo: Math.min(...ys), hi: Math.max(...ys) }
  }
  /** The floor height of a building: the highest ground under it, with a plinth filling the gap below. */
  const pad = (a: number, across: number, lenA: number, lenC: number): number => {
    const { lo, hi } = spread(a, across, lenA, lenC)
    if (hi - lo > 0.02) buildings.push(lbox(at(a, 0, across, lo - 0.1), 0, (hi - lo + 0.1) / 2, 0, lenA + 0.3, hi - lo + 0.1, lenC + 0.3, c(K.siloDome)))
    return hi
  }
  // yard and track: flat gravel a hand above the fields, following the ground
  const [yLo, yHi] = [s * (farm.setbackM - 15), s * (farm.setbackM + 15)].toSorted((p, q) => p - q)
  props.push(colored(buildStrip(path, d0 - 20, d0 + 20, { innerM: yLo, outerM: yHi, dyM: YARD_DY_M }), c(K.gravel)))
  const trackEnd = farm.setbackM - YARD_ACROSS_M / 2 + 2
  if (trackEnd - ROAD_HALF_WIDTH_M - 0.05 > 1) {
    const [tLo, tHi] = [s * (ROAD_HALF_WIDTH_M + 0.05), s * trackEnd].toSorted((p, q) => p - q)
    props.push(colored(buildStrip(path, d0 - TRACK_WIDTH_M / 2, d0 + TRACK_WIDTH_M / 2, { innerM: tLo, outerM: tHi, dyM: YARD_DY_M }), c(K.gravel)))
  }
  // barn: broadside to the road, white-trimmed door in the gable end, gambrel roof
  const barn = at(-8, 0, 6, pad(-8, 6, 16.6, 9))
  buildings.push(lbox(barn, 0, 2.25, 0, 16, 4.5, 9, c(K.barn)))
  buildings.push(profilePrism({ ...barn, cy: barn.cy + 4.5 }, 16.6, [[-5, 0], [-3.9, 1.9], [0, 3.1], [3.9, 1.9], [5, 0]], c(K.barnRoof)))
  buildings.push(lbox(barn, 8.06, 1.7, 0, 0.12, 3.4, 3.6, c(K.trim)))
  buildings.push(lbox(barn, 8.1, 1.7, 0, 0.12, 3.0, 3.0, hexToLinearRgb(0x7a2a20)))
  buildings.push(lbox(barn, 8.06, 5.0, 0, 0.12, 1.0, 1.0, c(K.trim)))
  // farmhouse
  const house = at(10, 0, -3, pad(10, -3, 9.8, 8))
  buildings.push(lbox(house, 0, 2.2, 0, 9, 4.4, 7, c(K.house)))
  buildings.push(gableRoofMesh({ ...house, cy: house.cy + 4.4, sizeAlong: 9.8, sizeAcross: 8, rise: 2.8, color: c(K.houseRoof) }))
  buildings.push(lbox(house, 2.5, 6.4, 1.8, 0.9, 2, 0.9, c(K.barnRoof)))
  // door and windows on the road-facing wall (across -3 - 3.5), a hand proud of it
  const wall = -3 - 3.5 - 0.02
  buildings.push(lbox({ ...at(10, 0, wall), cy: house.cy }, 0, 1.1, 0, 1.1, 2.2, 0.1, c(K.barn)))
  for (const a of [-2.8, 2.8]) buildings.push(lbox({ ...at(10 + a, 0, wall), cy: house.cy }, 0, 2.6, 0, 1.2, 1.2, 0.1, hexToLinearRgb(0x35506a)))
  // silos
  for (const [a, across] of [[-19, 6], [-19, 10.5]] as const) {
    const base = at(a, 0, across, spread(a, across, 4.4, 4.4).lo - 0.05)
    const top: V3 = [base.cx, base.cy + 11, base.cz]
    buildings.push(frustum([base.cx, base.cy, base.cz], top, 2.1, 2.1, 8, c(K.silo), c(K.silo)))
    buildings.push(coneMesh({ cx: top[0], cy: top[1], cz: top[2], radius: 2.2, height: 1.7, sides: 8, color: c(K.siloDome) }))
  }
  // hay: round bales (axis across the road) and a square stack, then the tractor
  for (const [a, across, up] of [[-12, -4, 0.85], [-12, -6.2, 0.85], [-12, -5.1, 2.5]] as const) {
    const b = at(a, up, across)
    const dir = f.headingRad
    const ax: V3 = [Math.cos(dir) * 0.65, 0, Math.sin(dir) * 0.65]
    props.push(frustum([b.cx - ax[0], b.cy, b.cz - ax[2]], [b.cx + ax[0], b.cy, b.cz + ax[2]], 0.85, 0.85, 8, c(K.hay), c(K.hayDark)))
  }
  for (const [a, across, up] of [[-3, -10, 0.35], [-3, -10, 1.05], [-1.6, -10, 0.35]] as const) props.push(lbox(at(a, up, across), 0, 0, 0, 1.2, 0.7, 0.75, c(K.hayDark)))
  const tractor = at(4, 0, 9)
  const t = { ...tractor, headingRad: tractor.headingRad + 0.45 }
  props.push(lbox(t, 0, 1.1, 0, 1.9, 0.9, 1.0, c(K.tractor)))
  props.push(lbox(t, 1.3, 0.95, 0, 0.9, 0.7, 0.8, c(K.tractor)))
  props.push(lbox(t, -0.45, 2.0, 0, 1.0, 1.2, 1.0, c(K.tractorCab)))
  props.push(lbox(t, 1.2, 1.8, 0.35, 0.1, 0.9, 0.1, c(K.tractorCab)))
  for (const [a, r, across] of [[-0.7, 0.8, 0.85], [-0.7, 0.8, -0.85], [1.2, 0.5, 0.75], [1.2, 0.5, -0.75]] as const) {
    const w = toWorld(t, a, r, across)
    const ax: V3 = [Math.cos(t.headingRad) * 0.22, 0, Math.sin(t.headingRad) * 0.22]
    props.push(frustum([w[0] - ax[0], w[1], w[2] - ax[2]], [w[0] + ax[0], w[1], w[2] + ax[2]], r, r, 8, c(K.tyre)))
  }
  // mailbox on the verge by the track
  const verge = spotAt(path, farm.distanceM + 3, s * (ROAD_HALF_WIDTH_M + 1.6))
  const vf = frameOf(verge)
  props.push(lbox(vf, 0, 0.55, 0, 0.1, 1.1, 0.1, c(K.post)))
  props.push(lbox(vf, 0, 1.2, 0, 0.5, 0.3, 0.3, c(K.mail)))
  return { buildings, props }
}

/** The chunk's farmsteads, merged. The buildings carry primitive ids so their outlines weld per building. */
export function farmMeshes(path: RoadPath, farms: readonly Farm[]): FarmMeshes {
  if (farms.length === 0) return { buildings: EMPTY_MESH, props: EMPTY_MESH }
  const all = farms.map((fm) => farmParts(path, fm))
  return {
    buildings: mergeMeshes(all.flatMap((p) => p.buildings), { primitives: true }),
    props: mergeMeshes(all.flatMap((p) => p.props)),
  }
}
