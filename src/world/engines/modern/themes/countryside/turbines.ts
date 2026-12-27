import type { ChunkLayout } from '../../../../layout'
import { boxMesh, clampLateral, mergeMeshes, type MeshArrays } from '../../../../meshArrays'
import { roadAt, type RoadPath } from '../../../../roadPath'
import { hexToLinearRgb } from '../../palette'
import type { V3 } from '../../shapes'
import { inFarm, type Farm } from './farm'
import type { FieldMap } from './fields'
import { frustum, rngFor, taperedBar } from './geometry'
import { COUNTRYSIDE_COLORS as K } from './palette'

/** Blade tips stay at least this far (beyond the blade radius) from every point of the road. */
export const TURBINE_CLEARANCE_M = 14
/** Radians per second: slow and steady, the same for every turbine (each has its own phase). */
export const ROTOR_RATE = 0.9

export interface Turbine {
  distanceM: number
  lateralM: number
  x: number
  y: number
  z: number
  hubM: number
  radiusM: number
  yawRad: number
  phase: number
  /** Rotor speed in rad/s; each turbine has its own. */
  rateRadS: number
}

/** The shared yaw of the whole wind farm: they all face the wind of this route. */
const windYaw = (seed: number) => ((seed >>> 3) % 628) / 100

/** Smallest horizontal distance from a point to the road's centre line, searching ±searchM along it from `d`. */
export function distanceToRoad(path: RoadPath, x: number, z: number, d: number, searchM: number): number {
  let best = Infinity
  for (let at = Math.max(0, d - searchM); at <= Math.min(path.lengthM, d + searchM); at += 5) {
    const n = roadAt(path, at)
    best = Math.min(best, Math.hypot(n.x - x, n.z - z))
  }
  return best
}

/** The tower base is this far from anything that could stand there: a fence, a hedge, an animal, a farm. */
export const BASE_CLEAR_M = 5

/** True when a tower at (distanceM, lateralM) would stand in a fenced pasture, on a hedge line or in a farm yard. */
function onFarmland(map: FieldMap, farms: readonly Farm[], side: 1 | -1, distanceM: number, lateralM: number): boolean {
  if (inFarm(farms, distanceM, lateralM, 10)) return true
  const l = Math.abs(lateralM)
  for (const o of [-BASE_CLEAR_M, 0, BASE_CLEAR_M]) {
    const band = map.bandsOf(side).findIndex((b) => l + o >= b.innerM && l + o < b.outerM)
    if (band < 0) continue
    for (const dd of [-BASE_CLEAR_M, 0, BASE_CLEAR_M]) {
      if (map.fieldAt(side, band, distanceM + dd).fenced) return true
    }
  }
  const band = map.bandsOf(side).find((b) => l >= b.innerM - BASE_CLEAR_M && l < b.outerM + BASE_CLEAR_M)
  if (!band) return false
  if (Math.min(Math.abs(l - band.innerM), Math.abs(l - band.outerM)) < BASE_CLEAR_M) return true // a hedge edge along the road
  const into = (((distanceM - band.offsetM) % band.cellM) + band.cellM) % band.cellM
  return Math.min(into, band.cellM - into) < BASE_CLEAR_M // a cross hedge at a cell start
}

/**
 * Up to two turbines per chunk, 80 to 115 m to the hub, from 60 m out to the distant ridges at 340 m. Their distance
 * is kept 50 m inside the chunk so neighbours never crowd each other, and a bend that brings the road back closer than
 * the blades can reach (plus the clearance) rejects the spot.
 */
export function turbinesIn(path: RoadPath, layout: ChunkLayout, seed: number, map: FieldMap, farms: readonly Farm[]): Turbine[] {
  const rand = rngFor(seed, 9900, layout.index)
  const len = Math.min(layout.toM, path.lengthM) - layout.fromM
  const out: Turbine[] = []
  for (let i = 0; i < 3; i++) {
    const at = rand()
    const side = rand() < 0.5 ? 1 : -1
    const far = rand()
    const hubM = 80 + rand() * 35
    const phase = rand() * Math.PI * 2
    const jitter = (rand() - 0.5) * 0.7
    const present = rand() < 0.45
    const rateJitter = rand()
    if (!present || len < 120 || out.length >= 2) continue
    const d = layout.fromM + 50 + at * (len - 100)
    const lateralM = side * (62 + far * far * 280)
    const radiusM = 28 + (hubM - 80) * 0.3
    const node = roadAt(path, d)
    if (clampLateral(lateralM, node) !== lateralM) continue // another part of the route is nearer
    const x = node.x + Math.cos(node.headingRad) * lateralM
    const z = node.z + Math.sin(node.headingRad) * lateralM
    if (distanceToRoad(path, x, z, d, 420) < radiusM + TURBINE_CLEARANCE_M) continue
    if (out.some((o) => Math.hypot(o.x - x, o.z - z) < 90)) continue
    if (onFarmland(map, farms, side, d, lateralM)) continue
    out.push({
      distanceM: d, lateralM, x, y: node.y - 0.04, z, hubM, radiusM, yawRad: windYaw(seed) + jitter, phase,
      rateRadS: ROTOR_RATE * (0.75 + rateJitter * 0.5),
    })
  }
  return out
}

export interface TurbineMesh {
  mesh: MeshArrays
  /** Per-vertex data for the spin shader: the rotor centre, and (phase, axis yaw, rate; rate 0 = fixed). */
  hub: Float32Array
  spin: Float32Array
}

const WHITE = hexToLinearRgb(K.turbine)

function turbineParts(t: Turbine): { fixed: MeshArrays[]; rotor: MeshArrays[]; hub: V3 } {
  const axis: V3 = [Math.cos(t.yawRad), 0, Math.sin(t.yawRad)]
  const hub: V3 = [t.x, t.y + t.hubM, t.z]
  const fixed: MeshArrays[] = [
    frustum([t.x, t.y, t.z], [t.x, t.y + t.hubM - 1.4, t.z], 2.3, 1.3, 8, WHITE),
    boxMesh({
      cx: hub[0] - axis[0] * 1.6, cy: hub[1], cz: hub[2] - axis[2] * 1.6,
      sizeAlong: 6.5, sizeUp: 3.2, sizeAcross: 3.2, headingRad: Math.atan2(axis[0], -axis[2]), color: WHITE,
    }),
  ]
  const nose: V3 = [hub[0] + axis[0] * 3.2, hub[1], hub[2] + axis[2] * 3.2]
  const rotor: MeshArrays[] = [frustum([hub[0] + axis[0] * 1.2, hub[1], hub[2] + axis[2] * 1.2], nose, 1.5, 0.35, 6, WHITE)]
  const across: V3 = [-axis[2], 0, axis[0]] // horizontal, in the rotor plane
  for (let k = 0; k < 3; k++) {
    const ang = (k / 3) * Math.PI * 2
    const r: V3 = [Math.sin(ang) * across[0], Math.cos(ang), Math.sin(ang) * across[2]]
    const p0: V3 = [hub[0] + r[0] * 1.4, hub[1] + r[1] * 1.4, hub[2] + r[2] * 1.4]
    const p1: V3 = [hub[0] + r[0] * t.radiusM, hub[1] + r[1] * t.radiusM, hub[2] + r[2] * t.radiusM]
    rotor.push(taperedBar(p0, p1, axis, 2.6, 0.6, 0.5, 0.2, WHITE))
  }
  return { fixed, rotor, hub }
}

/** Towers and nacelles are fixed; hub and blades carry the spin data (the shader turns them about the rotor axis). */
export function turbinesMesh(path: RoadPath, layout: ChunkLayout, seed: number, map: FieldMap, farms: readonly Farm[]): TurbineMesh | null {
  const turbines = turbinesIn(path, layout, seed, map, farms)
  if (turbines.length === 0) return null
  const parts: MeshArrays[] = []
  const hubs: V3[] = []
  const spins: V3[] = []
  for (const t of turbines) {
    const { fixed, rotor, hub } = turbineParts(t)
    for (const m of fixed) {
      parts.push(m)
      hubs.push(hub)
      spins.push([0, t.yawRad, 0])
    }
    for (const m of rotor) {
      parts.push(m)
      hubs.push(hub)
      spins.push([t.phase, t.yawRad, t.rateRadS])
    }
  }
  const mesh = mergeMeshes(parts)
  const hub = new Float32Array(mesh.positions.length)
  const spin = new Float32Array(mesh.positions.length)
  let o = 0
  parts.forEach((p, i) => {
    for (let v = 0; v < p.positions.length / 3; v++, o += 3) {
      hub.set(hubs[i], o)
      spin.set(spins[i], o)
    }
  })
  return { mesh, hub, spin }
}
