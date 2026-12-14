import { buildRoute } from '../route/profile'
import type { GpxPoint, Route } from '../route/types'
import { totalDurationS } from './timeline'
import type { Workout } from './types'

const POINT_SPACING_M = 25
const START_LAT = 51.5
const START_LON = -0.1
const START_ELE_M = 100
const M_PER_DEG_LAT = (6_371_000 * Math.PI) / 180
/** The rider is assumed never to average faster than this; the road gets 2 km on top. */
const ROAD_SPEED_MPS = 20
const ROAD_MARGIN_M = 2000
/** Per-sine grade contribution; three sines keep the sum under the ±4 % bound. */
const SINE_GRADE_PCT = 1.2
const MAX_TURN_DEG = 1.8
const TURN_WAVES = 2

/** FNV-1a: a stable seed from a workout id. */
export function hashSeed(text: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** A gently rolling road going roughly north: grades within ±4 %, at most 2° of bend per 25 m. */
export function workoutRoadPoints(seed: number, lengthM: number): GpxPoint[] {
  const rand = mulberry32(seed)
  const between = (lo: number, hi: number) => lo + rand() * (hi - lo)

  const hills = [0, 1, 2].map(() => {
    const wavelengthM = between(400, 1800)
    return {
      // amplitude × 2π / wavelength = grade contribution
      amplitudeM: (SINE_GRADE_PCT / 100) * wavelengthM / (2 * Math.PI),
      wavelengthM,
      phase: between(0, 2 * Math.PI),
    }
  })
  const bends = Array.from({ length: TURN_WAVES }, () => ({
    wavelengthM: between(600, 2500),
    phase: between(0, 2 * Math.PI),
  }))

  const count = Math.ceil(lengthM / POINT_SPACING_M) + 1
  const points: GpxPoint[] = []
  let heading = 0 // radians clockwise from north
  let lat = START_LAT
  let lon = START_LON
  const eleAt = (d: number) =>
    START_ELE_M + hills.reduce((s, h) => s + h.amplitudeM * (Math.sin((2 * Math.PI * d) / h.wavelengthM + h.phase) - Math.sin(h.phase)), 0)

  for (let i = 0; i <= count; i++) {
    const d = i * POINT_SPACING_M
    points.push({ lat, lon, eleM: eleAt(d) })
    const turnDeg =
      (MAX_TURN_DEG / TURN_WAVES) * bends.reduce((s, b) => s + Math.sin((2 * Math.PI * d) / b.wavelengthM + b.phase), 0)
    heading += (turnDeg * Math.PI) / 180
    lat += (POINT_SPACING_M * Math.cos(heading)) / M_PER_DEG_LAT
    lon += (POINT_SPACING_M * Math.sin(heading)) / (M_PER_DEG_LAT * Math.cos((lat * Math.PI) / 180))
  }
  return points
}

/** The visual road a workout ride moves along (hills never change resistance). */
export function workoutRoad(w: Workout): Route {
  return buildRoute(w.name, workoutRoadPoints(hashSeed(w.id), totalDurationS(w) * ROAD_SPEED_MPS + ROAD_MARGIN_M))
}
