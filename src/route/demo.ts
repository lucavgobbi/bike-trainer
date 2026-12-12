import type { GpxPoint } from './types'

const POINT_SPACING_M = 25
const START_LAT = 51.5
const START_LON = -0.1
const START_ELE_M = 100
const M_PER_DEG_LAT = (6_371_000 * Math.PI) / 180

/** [length m, grade %]. The −11% descent is steeper than the −10% trainer clamp, so the demo shows the clamp. */
const SEGMENTS: [number, number][] = [
  [500, 0],
  [1000, 8],
  [500, 0],
  [1000, -11],
  [1000, 3],
]

/** A 4 km route going north, one point every 25 m, for demoing route mode without a GPX file. */
export function demoRoutePoints(): GpxPoint[] {
  const points: GpxPoint[] = [{ lat: START_LAT, lon: START_LON, eleM: START_ELE_M }]
  let distance = 0
  let ele = START_ELE_M
  for (const [length, grade] of SEGMENTS) {
    for (let d = 0; d < length; d += POINT_SPACING_M) {
      distance += POINT_SPACING_M
      ele += (POINT_SPACING_M * grade) / 100
      points.push({ lat: START_LAT + distance / M_PER_DEG_LAT, lon: START_LON, eleM: ele })
    }
  }
  return points
}
