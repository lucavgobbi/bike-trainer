import type { Route } from '../route/types'

export const MIN_VERTICAL_SPAN_M = 50
export const VIEW_WIDTH = 1000
export const VIEW_HEIGHT = 200

export interface ProfileGeometry {
  /** Decimated to at most maxPoints; always includes the first and last sample. */
  points: { x: number; y: number }[]
  /** Clamped to [0, width]. */
  xOf(distanceM: number): number
  /** SVG y: higher elevation gives a smaller y. */
  yOf(eleM: number): number
  /** Displayed (padded) elevation range. */
  minEleM: number
  maxEleM: number
}

export function buildProfileGeometry(
  route: Route,
  o: { width?: number; height?: number; maxPoints?: number } = {},
): ProfileGeometry {
  const width = o.width ?? VIEW_WIDTH
  const height = o.height ?? VIEW_HEIGHT
  const maxPoints = Math.max(2, o.maxPoints ?? 600)

  // Pad 10% each side, then widen to a minimum span so a flat route looks flat.
  const pad = (route.maxEleM - route.minEleM) * 0.1
  let minEleM = route.minEleM - pad
  let maxEleM = route.maxEleM + pad
  if (maxEleM - minEleM < MIN_VERTICAL_SPAN_M) {
    const mid = (minEleM + maxEleM) / 2
    minEleM = mid - MIN_VERTICAL_SPAN_M / 2
    maxEleM = mid + MIN_VERTICAL_SPAN_M / 2
  }

  const xOf = (distanceM: number) => {
    if (!(route.lengthM > 0) || !Number.isFinite(distanceM)) return 0
    return Math.min(width, Math.max(0, (distanceM / route.lengthM) * width))
  }
  const yOf = (eleM: number) => height * (1 - (eleM - minEleM) / (maxEleM - minEleM))

  const n = route.samples.length
  const count = Math.min(n, maxPoints)
  const points: { x: number; y: number }[] = []
  for (let k = 0; k < count; k++) {
    const s = route.samples[count === 1 ? 0 : Math.round((k * (n - 1)) / (count - 1))]
    points.push({ x: xOf(s.distanceM), y: yOf(s.eleM) })
  }
  return { points, xOf, yOf, minEleM, maxEleM }
}
