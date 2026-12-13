export const EARTH_R_M = 6_371_000

export interface Projection {
  toLocal(lat: number, lon: number): { x: number; z: number }
}

/** Equirectangular around the origin: x = R·cos(originLat)·Δlon, z = −R·Δlat (east +x, north −z). */
export function makeProjection(originLat: number, originLon: number): Projection {
  const rad = Math.PI / 180
  const kx = EARTH_R_M * Math.cos(originLat * rad) * rad
  const kz = EARTH_R_M * rad
  return {
    toLocal(lat, lon) {
      return { x: kx * (lon - originLon), z: kz * (originLat - lat) }
    },
  }
}
