export interface GpxPoint {
  lat: number
  lon: number
  /** Elevation in metres, or null when the file has none for this point. */
  eleM: number | null
}

export interface ParsedGpx {
  name: string
  points: GpxPoint[]
}

export interface RouteSample {
  distanceM: number
  lat: number
  lon: number
  eleM: number
  /** Real route grade in percent (physics and avatar use this; the trainer gets a clamped version). */
  gradePct: number
}

export interface Route {
  name: string
  lengthM: number
  spacingM: number
  /** Uniform spacing: samples[i].distanceM = i × spacingM; the last sample is at lengthM. */
  samples: RouteSample[]
  ascentM: number
  descentM: number
  minEleM: number
  maxEleM: number
  hasElevation: boolean
}
