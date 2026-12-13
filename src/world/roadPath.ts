import type { Route } from '../route/types'
import { makeProjection } from './projection'

/** Uniform spacing: points[i] is at i × spacingM, the last at lengthM. */
export interface RoadSource {
  lengthM: number
  spacingM: number
  points: { x: number; y: number; z: number }[]
}

export interface RoadNode {
  distanceM: number
  x: number
  y: number
  z: number
  headingRad: number
  curvature: number
  gradePct: number
}

export interface RoadPath {
  lengthM: number
  spacingM: number
  nodes: RoadNode[]
}

const MIN_CHORD_M = 1e-6
const SMOOTH_HALF_WINDOW = 2

function wrap(a: number): number {
  const twoPi = 2 * Math.PI
  let r = a % twoPi
  if (r > Math.PI) r -= twoPi
  else if (r <= -Math.PI) r += twoPi
  return r
}

export function roadSourceFromRoute(route: Route): RoadSource {
  const first = route.samples[0]
  const proj = makeProjection(first.lat, first.lon)
  return {
    lengthM: route.lengthM,
    spacingM: route.spacingM,
    points: route.samples.map((s) => {
      const { x, z } = proj.toLocal(s.lat, s.lon)
      return { x, y: s.eleM, z }
    }),
  }
}

export function buildRoadPath(src: RoadSource): RoadPath {
  const n = src.points.length
  if (n < 2) throw new Error('A road needs at least 2 points')
  const { spacingM } = src

  // Moving average of window 5, shrinking symmetrically at the ends (a straight line is unchanged).
  const xs: number[] = []
  const zs: number[] = []
  for (let i = 0; i < n; i++) {
    const h = Math.min(SMOOTH_HALF_WINDOW, i, n - 1 - i)
    let sx = 0
    let sz = 0
    for (let k = i - h; k <= i + h; k++) {
      sx += src.points[k].x
      sz += src.points[k].z
    }
    xs.push(sx / (2 * h + 1))
    zs.push(sz / (2 * h + 1))
  }
  const ys = src.points.map((p) => p.y)

  // Heading from the chord i−1 → i+1 (one-sided at the ends); a stationary chord reuses the previous heading.
  const headings: number[] = []
  for (let i = 0; i < n; i++) {
    const i0 = Math.max(0, i - 1)
    const j = Math.min(n - 1, i + 1)
    const dx = xs[j] - xs[i0]
    const dz = zs[j] - zs[i0]
    if (Math.hypot(dx, dz) < MIN_CHORD_M) headings.push(i === 0 ? 0 : headings[i - 1])
    else headings.push(Math.atan2(dx, -dz))
  }

  // Curvature and grade use the index difference × spacing, not the (shorter, smoothed) chord.
  const nodes: RoadNode[] = []
  for (let i = 0; i < n; i++) {
    const i0 = Math.max(0, i - 1)
    const j = Math.min(n - 1, i + 1)
    const run = (j - i0) * spacingM
    nodes.push({
      distanceM: i === n - 1 ? src.lengthM : i * spacingM,
      x: xs[i],
      y: ys[i],
      z: zs[i],
      headingRad: headings[i],
      curvature: wrap(headings[j] - headings[i0]) / run,
      gradePct: ((ys[j] - ys[i0]) / run) * 100,
    })
  }
  return { lengthM: src.lengthM, spacingM, nodes }
}

export function roadAt(path: RoadPath, distanceM: number): RoadNode {
  const { nodes } = path
  const d = Number.isFinite(distanceM) ? Math.min(Math.max(distanceM, 0), path.lengthM) : 0
  const pos = d / path.spacingM
  const i = Math.min(Math.floor(pos), nodes.length - 2)
  const t = Math.min(Math.max(pos - i, 0), 1)
  const a = nodes[i]
  const b = nodes[i + 1]
  const lerp = (u: number, v: number) => u + (v - u) * t
  return {
    distanceM: d,
    x: lerp(a.x, b.x),
    y: lerp(a.y, b.y),
    z: lerp(a.z, b.z),
    headingRad: wrap(a.headingRad + wrap(b.headingRad - a.headingRad) * t),
    curvature: lerp(a.curvature, b.curvature),
    gradePct: lerp(a.gradePct, b.gradePct),
  }
}
