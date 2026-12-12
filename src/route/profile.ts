import type { GpxPoint, Route, RouteSample } from './types'

export class RouteError extends Error {}

export const SPACING_M = 10
export const MIN_ROUTE_LENGTH_M = 100
export const MAX_ROUTE_GRADE_PCT = 30
export const SPIKE_GRADE_PCT = 25
export const MAX_SPIKE_RUN = 3

const EARTH_R = 6_371_000
const MIN_POINT_GAP_M = 0.1

const rad = (d: number) => (d * Math.PI) / 180

function haversine(a: GpxPoint, b: GpxPoint): number {
  const dLat = rad(b.lat - a.lat)
  const dLon = rad(b.lon - a.lon)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2
  return 2 * EARTH_R * Math.asin(Math.min(1, Math.sqrt(h)))
}

/** Fill missing elevations by linear interpolation over distance; the ends take the nearest known value. */
function fillElevation(dist: number[], ele: (number | null)[]): number[] {
  const known = ele.map((e, i) => (e === null ? -1 : i)).filter((i) => i >= 0)
  const out: number[] = new Array(ele.length)
  for (let i = 0; i < ele.length; i++) {
    const e = ele[i]
    if (e !== null) {
      out[i] = e
      continue
    }
    let prev = -1
    let next = -1
    for (const k of known) {
      if (k < i) prev = k
      else {
        next = k
        break
      }
    }
    if (prev < 0) out[i] = ele[next] as number
    else if (next < 0) out[i] = ele[prev] as number
    else {
      const t = (dist[i] - dist[prev]) / (dist[next] - dist[prev])
      out[i] = (ele[prev] as number) + t * ((ele[next] as number) - (ele[prev] as number))
    }
  }
  return out
}

const gradeBetween = (d: number[], e: number[], i: number, j: number) =>
  ((e[j] - e[i]) / (d[j] - d[i])) * 100

/**
 * Remove elevation spikes on the *source* points (before resampling), judged by grade between
 * source points so it works at any spacing. Mutates `ele`.
 */
function despike(d: number[], e: number[]): void {
  const n = e.length
  // Interior runs of 1…MAX_SPIKE_RUN points between two steep, opposite-signed grades.
  for (let i = 1; i < n - 1; i++) {
    for (let len = 1; len <= MAX_SPIKE_RUN; len++) {
      const j = i + len - 1
      const a = i - 1
      const b = j + 1
      if (b > n - 1) break
      const gIn = gradeBetween(d, e, a, i)
      const gOut = gradeBetween(d, e, j, b)
      if (Math.abs(gIn) <= SPIKE_GRADE_PCT || Math.abs(gOut) <= SPIKE_GRADE_PCT) continue
      if (Math.sign(gIn) === Math.sign(gOut)) continue
      const line = (k: number) => e[a] + ((d[k] - d[a]) / (d[b] - d[a])) * (e[b] - e[a])
      let side = 0
      let sameSide = true
      for (let k = i; k <= j; k++) {
        const s = Math.sign(e[k] - line(k))
        if (s === 0 || (side !== 0 && s !== side)) {
          sameSide = false
          break
        }
        side = s
      }
      if (!sameSide) continue
      for (let k = i; k <= j; k++) e[k] = line(k)
      break
    }
  }
  // End points: a steep first/last segment followed by a gentle one.
  if (n >= 3) {
    if (
      Math.abs(gradeBetween(d, e, 0, 1)) > SPIKE_GRADE_PCT &&
      Math.abs(gradeBetween(d, e, 1, 2)) < SPIKE_GRADE_PCT / 2
    ) {
      e[0] = e[1]
    }
    if (
      Math.abs(gradeBetween(d, e, n - 2, n - 1)) > SPIKE_GRADE_PCT &&
      Math.abs(gradeBetween(d, e, n - 3, n - 2)) < SPIKE_GRADE_PCT / 2
    ) {
      e[n - 1] = e[n - 2]
    }
  }
}

/** Windowed filter whose window shrinks symmetrically at the ends (a straight slope survives unchanged). */
function windowed(values: number[], width: number, reduce: (w: number[]) => number): number[] {
  const half = (width - 1) / 2
  return values.map((_, i) => {
    const h = Math.min(half, i, values.length - 1 - i)
    return reduce(values.slice(i - h, i + h + 1))
  })
}

const median = (w: number[]) => [...w].sort((x, y) => x - y)[(w.length - 1) >> 1]
const mean = (w: number[]) => w.reduce((s, x) => s + x, 0) / w.length

export function buildRoute(name: string, points: GpxPoint[]): Route {
  // 1. Cumulative distance; drop repeats.
  const kept: GpxPoint[] = []
  const dist: number[] = []
  for (const p of points) {
    if (kept.length === 0) {
      kept.push(p)
      dist.push(0)
      continue
    }
    const gap = haversine(kept[kept.length - 1], p)
    if (gap < MIN_POINT_GAP_M) continue
    kept.push(p)
    dist.push(dist[dist.length - 1] + gap)
  }
  const lengthM = dist[dist.length - 1] ?? 0
  // 2.
  if (kept.length < 2 || lengthM < MIN_ROUTE_LENGTH_M) {
    throw new RouteError('Route is too short to ride (under 100 m)')
  }

  // 3.
  const hasElevation = kept.some((p) => p.eleM !== null)
  const srcEle = hasElevation
    ? fillElevation(dist, kept.map((p) => p.eleM))
    : kept.map(() => 0)
  // 4.
  if (hasElevation) despike(dist, srcEle)

  // 5. Resample at uniform spacing, last sample exactly at lengthM.
  const count = Math.ceil(lengthM / SPACING_M)
  const spacingM = lengthM / count
  const lat: number[] = []
  const lon: number[] = []
  let ele: number[] = []
  let seg = 0
  for (let k = 0; k <= count; k++) {
    const dk = k === count ? lengthM : k * spacingM
    while (seg < kept.length - 2 && dist[seg + 1] < dk) seg++
    const t = (dk - dist[seg]) / (dist[seg + 1] - dist[seg])
    lat.push(kept[seg].lat + t * (kept[seg + 1].lat - kept[seg].lat))
    lon.push(kept[seg].lon + t * (kept[seg + 1].lon - kept[seg].lon))
    ele.push(srcEle[seg] + t * (srcEle[seg + 1] - srcEle[seg]))
  }

  // 6. Second line of defence: median(5) then moving average(7).
  if (hasElevation) ele = windowed(windowed(ele, 5, median), 7, mean)

  // 7. Grade over samples i-2…i+2.
  const samples: RouteSample[] = ele.map((eleM, i) => {
    const distanceM = i === count ? lengthM : i * spacingM
    let gradePct = 0
    if (hasElevation) {
      const lo = Math.max(0, i - 2)
      const hi = Math.min(count, i + 2)
      const raw = ((ele[hi] - ele[lo]) / ((hi - lo) * spacingM)) * 100
      gradePct = Math.max(-MAX_ROUTE_GRADE_PCT, Math.min(MAX_ROUTE_GRADE_PCT, raw))
    }
    return { distanceM, lat: lat[i], lon: lon[i], eleM, gradePct }
  })

  // 8.
  let ascentM = 0
  let descentM = 0
  for (let i = 1; i < ele.length; i++) {
    const delta = ele[i] - ele[i - 1]
    if (delta > 0) ascentM += delta
    else descentM -= delta
  }
  return {
    name,
    lengthM,
    spacingM,
    samples,
    ascentM,
    descentM,
    minEleM: Math.min(...ele),
    maxEleM: Math.max(...ele),
    hasElevation,
  }
}

export function routeAt(
  route: Route,
  distanceM: number,
): { lat: number; lon: number; eleM: number; gradePct: number } {
  const d = Math.min(route.lengthM, Math.max(0, Number.isFinite(distanceM) ? distanceM : 0))
  const last = route.samples.length - 1
  const i = Math.min(last - 1, Math.floor(d / route.spacingM))
  const a = route.samples[i]
  const b = route.samples[i + 1]
  const t = Math.min(1, Math.max(0, (d - a.distanceM) / (b.distanceM - a.distanceM)))
  const lerp = (x: number, y: number) => x + t * (y - x)
  return {
    lat: lerp(a.lat, b.lat),
    lon: lerp(a.lon, b.lon),
    eleM: lerp(a.eleM, b.eleM),
    gradePct: lerp(a.gradePct, b.gradePct),
  }
}
