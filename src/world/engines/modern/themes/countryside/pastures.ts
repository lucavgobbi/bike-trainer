import type { ChunkLayout } from '../../../../layout'
import { clampLateral, EMPTY_MESH, mergeMeshes, type MeshArrays } from '../../../../meshArrays'
import { roadAt, type RoadPath } from '../../../../roadPath'
import { hexToLinearRgb } from '../../palette'
import { blobMesh, type V3 } from '../../shapes'
import { inFarm, type Farm } from './farm'
import { FENCE_POST_STEP_M, HERD_BANDS, type Field, type FieldMap } from './fields'
import { frameOf, lbox, rngFor, slabMesh, spotAt, withBob, type Spot } from './geometry'
import { COUNTRYSIDE_COLORS as K } from './palette'

export type Species = 'cow' | 'sheep' | 'horse'

export interface Animal {
  species: Species
  distanceM: number
  lateralM: number
  turnRad: number
  scale: number
  color: number
  phase: number
}

/** Animals keep this far from the fence of their field. */
export const PASTURE_MARGIN_M = 4

const POST: V3 = hexToLinearRgb(K.post)
const WOOD: V3 = hexToLinearRgb(K.wood)

function isClamped(s: Spot, lateralM: number): boolean {
  return clampLateral(lateralM, s.node.curvature) !== lateralM
}

const RAIL_HEIGHT_M = 0.8
/** Fence posts and rails keep this far from a farm's yard and track (a gate's width of gap). */
const FARM_GAP_M = 1.5

/** One plank between two posts, tilted to the ground at each post: a single bar keeps a fenced pasture cheap. */
function railBetween(a: Spot, b: Spot): MeshArrays {
  return slabMesh([a.x, a.y + RAIL_HEIGHT_M, a.z], [b.x, b.y + RAIL_HEIGHT_M, b.z], 0.3, 0.06, WOOD)
}

/**
 * The stretches (from, to) of a fenced field's inner edge that this field draws: all of it, except where the band
 * inside it is also a fenced pasture (that one draws the shared edge as its outer edge).
 */
export function innerRuns(map: FieldMap, f: Field, to: number): [number, number][] {
  const runs: [number, number][] = []
  let from = f.fromM
  const inside = f.band > 0 ? map.fieldsIn(f.side, f.fromM, to).filter((x) => x.band === f.band - 1 && x.fenced) : []
  for (const x of inside) {
    if (x.fromM > from) runs.push([from, x.fromM])
    from = Math.max(from, Math.min(x.toM, to))
  }
  if (to > from) runs.push([from, to])
  return runs
}

/**
 * Post-and-rail fences around the fenced pastures of one chunk. Posts are spaced evenly between a field's corners.
 * A fence never crosses a farm's yard or track, and an edge shared by two fenced bands is drawn once.
 */
export function fencesMesh(path: RoadPath, layout: ChunkLayout, map: FieldMap, farms: readonly Farm[]): MeshArrays {
  const parts: MeshArrays[] = []
  const inChunk = (d: number) => d >= layout.fromM && d < layout.toM && d < path.lengthM
  /** Posts and rails already made (corners and run joints are reached by two lines): each is drawn once. */
  const drawn = new Set<string>()
  const points = new Map<string, { x: number; z: number; id: number }[]>()
  let nextId = 0
  /** The id of the post spot at `p`: an earlier spot within 10 cm counts as the same one (two lines reach a corner with rounding noise). */
  const pointId = (p: Spot): number => {
    const cx = Math.floor(p.x)
    const cz = Math.floor(p.z)
    for (let i = -1; i <= 1; i++) {
      for (let j = -1; j <= 1; j++) {
        const hit = points.get(`${cx + i},${cz + j}`)?.find((q) => Math.hypot(q.x - p.x, q.z - p.z) < 0.1)
        if (hit) return hit.id
      }
    }
    const key = `${cx},${cz}`
    const list = points.get(key) ?? []
    list.push({ x: p.x, z: p.z, id: nextId })
    points.set(key, list)
    return nextId++
  }
  /** True the first time a key is seen. */
  const once = (key: string): boolean => {
    if (drawn.has(key)) return false
    drawn.add(key)
    return true
  }
  /** A fence line from (d0, lat0) to (d1, lat1). A post or rail belongs to the chunk that holds the distance of its first post. */
  const line = (d0: number, lat0: number, d1: number, lat1: number, closed: boolean) => {
    const n = Math.max(1, Math.round(Math.hypot(d1 - d0, lat1 - lat0) / FENCE_POST_STEP_M))
    let prev: Spot | null = null
    let prevMine = false
    let prevOk = false
    let prevId = -1
    for (let j = 0; j <= n; j++) {
      const d = Math.min(path.lengthM, d0 + ((d1 - d0) * j) / n)
      const lat = lat0 + ((lat1 - lat0) * j) / n
      const sp = spotAt(path, d, lat)
      const ok = !isClamped(sp, lat) && !inFarm(farms, d, lat, FARM_GAP_M)
      const mine = inChunk(d)
      const id = ok ? pointId(sp) : -1
      if (ok && mine && (j < n || closed) && once(`post${id}`)) parts.push(lbox(frameOf(sp), 0, 0.55, 0, 0.12, 1.1, 0.12, POST))
      if (prev && prevMine && ok && prevOk && once(`rail${Math.min(prevId, id)}>${Math.max(prevId, id)}`)) parts.push(railBetween(prev, sp))
      prevId = id
      prev = sp
      prevMine = mine
      prevOk = ok
    }
  }
  for (const side of [1, -1] as const) {
    for (const f of map.fieldsIn(side, layout.fromM - 1, layout.toM + 1)) {
      if (!f.fenced) continue
      const to = Math.min(f.toM, path.lengthM)
      if (!(to > f.fromM)) continue
      const inner = f.innerM * side
      const outer = f.outerM * side
      for (const [from, end] of innerRuns(map, f, to)) line(from, inner, end, inner, end < to)
      line(f.fromM, outer, to, outer, false)
      // the end lines: skip the start one when the previous cell is also a fenced pasture (it draws its own end)
      const prevCell = map.field(side, f.band, f.cell - 1)
      if (!prevCell.fenced) line(f.fromM, inner, f.fromM, outer, true)
      line(to, inner, to, outer, true)
    }
  }
  return parts.length ? mergeMeshes(parts) : EMPTY_MESH
}

const SPECIES_COLORS = { cow: K.cows, sheep: K.sheep, horse: K.horses }

/** The herd of one fenced pasture: where each animal stands, all inside the field (and clear of its fence). */
export function herdOf(seed: number, f: Field): Animal[] {
  if (!f.fenced) return []
  const rand = rngFor(seed, 9500, f.side === 1 ? 0 : 1, f.band, f.cell)
  const r = rand()
  const species: Species = r < 0.45 ? 'cow' : r < 0.8 ? 'sheep' : 'horse'
  const count = species === 'cow' ? 3 + Math.floor(rand() * 3) : species === 'sheep' ? 5 + Math.floor(rand() * 5) : 2 + Math.floor(rand() * 2)
  const palette = SPECIES_COLORS[species]
  const out: Animal[] = []
  const from = f.fromM + PASTURE_MARGIN_M
  const span = f.toM - f.fromM - PASTURE_MARGIN_M * 2
  const width = f.outerM - f.innerM - PASTURE_MARGIN_M * 2
  for (let i = 0; i < count; i++) {
    let d = 0
    let lat = 0
    let placed = false
    for (let attempt = 0; attempt < 4 && !placed; attempt++) {
      d = from + rand() * span
      lat = (f.innerM + PASTURE_MARGIN_M + rand() * width) * f.side
      placed = out.every((o) => Math.hypot(o.distanceM - d, o.lateralM - lat) > 3.4)
    }
    const turnRad = rand() * Math.PI * 2
    const scale = 0.9 + rand() * 0.25
    const color = palette[Math.floor(rand() * palette.length)]
    const phase = rand() * 6.28
    if (placed) out.push({ species, distanceM: d, lateralM: lat, turnRad, scale, color, phase }) // no room: skip it
  }
  return out
}

/** An animal this close to the centre of curvature would stand where the ground strip folds over. */
const ANIMAL_RADIUS_M = 2.5
const FARM_ANIMAL_GAP_M = 3

const dark = hexToLinearRgb(0x2a2a2e)

function animalMesh(path: RoadPath, a: Animal): MeshArrays {
  const sp = spotAt(path, a.distanceM, a.lateralM)
  const f = frameOf(sp, a.turnRad)
  const s = a.scale
  const body = hexToLinearRgb(a.color)
  const parts: MeshArrays[] = []
  const still = (m: MeshArrays) => parts.push(withBob(m, 0, 0))
  const moving = (m: MeshArrays, amp: number) => parts.push(withBob(m, a.phase, amp))
  if (a.species === 'cow') {
    still(lbox(f, 0, 1.15 * s, 0, 2.0 * s, 0.95 * s, 0.85 * s, body))
    if (a.color === K.cows[0]) still(lbox(f, 0.3 * s, 1.17 * s, 0, 0.7 * s, 0.97 * s, 0.87 * s, dark))
    for (const [x, z] of [[0.7, 0.28], [0.7, -0.28], [-0.7, 0.28], [-0.7, -0.28]]) still(lbox(f, x * s, 0.35 * s, z * s, 0.2 * s, 0.7 * s, 0.2 * s, dark))
    moving(lbox(f, 1.25 * s, 1.15 * s, 0, 0.55 * s, 0.5 * s, 0.45 * s, body), 0.1)
    moving(lbox(f, -1.05 * s, 1.1 * s, 0, 0.08 * s, 0.75 * s, 0.08 * s, dark), 0.07)
  } else if (a.species === 'sheep') {
    const [cx, cy, cz] = [sp.x, sp.y + 0.75 * s, sp.z]
    still(blobMesh({ cx, cy, cz, radius: 0.6 * s, color: body, sides: 6, rings: 3, squash: 0.85 }))
    for (const [x, z] of [[0.3, 0.2], [0.3, -0.2], [-0.3, 0.2], [-0.3, -0.2]]) still(lbox(f, x * s, 0.2 * s, z * s, 0.1 * s, 0.4 * s, 0.1 * s, dark))
    moving(lbox(f, 0.75 * s, 0.85 * s, 0, 0.35 * s, 0.32 * s, 0.28 * s, dark), 0.08)
  } else {
    still(lbox(f, 0, 1.4 * s, 0, 2.1 * s, 0.9 * s, 0.6 * s, body))
    for (const [x, z] of [[0.75, 0.2], [0.75, -0.2], [-0.75, 0.2], [-0.75, -0.2]]) still(lbox(f, x * s, 0.5 * s, z * s, 0.16 * s, 1.0 * s, 0.16 * s, dark))
    still(lbox(f, 1.15 * s, 1.95 * s, 0, 0.35 * s, 0.9 * s, 0.3 * s, body))
    moving(lbox(f, 1.5 * s, 2.25 * s, 0, 0.7 * s, 0.3 * s, 0.28 * s, body), 0.09)
    moving(lbox(f, -1.12 * s, 1.25 * s, 0, 0.1 * s, 0.9 * s, 0.1 * s, dark), 0.09)
  }
  return mergeMeshes(parts)
}

/** All animals of the chunk (an animal belongs to the chunk that holds its distance), merged; they carry bob data. */
export function animalsIn(path: RoadPath, layout: ChunkLayout, map: FieldMap, farms: readonly Farm[] = []): Animal[] {
  const out: Animal[] = []
  for (const side of [1, -1] as const) {
    for (let b = 0; b < Math.min(HERD_BANDS, map.bandsOf(side).length); b++) {
      for (const f of map.fieldsIn(side, layout.fromM - 1, layout.toM + 1).filter((x) => x.band === b)) {
        for (const a of herdOf(map.seed, f)) {
          if (!(a.distanceM >= layout.fromM && a.distanceM < layout.toM && a.distanceM < path.lengthM)) continue
          const out2 = a.lateralM + side * ANIMAL_RADIUS_M
          if (clampLateral(out2, roadAt(path, a.distanceM).curvature) !== out2) continue
          if (inFarm(farms, a.distanceM, a.lateralM, FARM_ANIMAL_GAP_M)) continue
          out.push(a)
        }
      }
    }
  }
  return out
}

export function animalsMesh(path: RoadPath, layout: ChunkLayout, map: FieldMap, farms: readonly Farm[]): MeshArrays {
  const animals = animalsIn(path, layout, map, farms)
  return animals.length ? mergeMeshes(animals.map((a) => animalMesh(path, a))) : EMPTY_MESH
}
