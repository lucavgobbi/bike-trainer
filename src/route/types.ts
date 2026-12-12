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
