export type UnitSystem = 'metric' | 'imperial'

const KM_PER_MILE = 1.609344
const FT_PER_M = 3.280839895
const LB_PER_KG = 2.2046226218

export const kmhToSpeed = (kmh: number, s: UnitSystem) => (s === 'imperial' ? kmh / KM_PER_MILE : kmh)
export const speedUnit = (s: UnitSystem) => (s === 'imperial' ? 'mph' : 'km/h')
export const metersToDistance = (m: number, s: UnitSystem) => (m / 1000) / (s === 'imperial' ? KM_PER_MILE : 1)
export const distanceUnit = (s: UnitSystem) => (s === 'imperial' ? 'mi' : 'km')
export const metersToElevation = (m: number, s: UnitSystem) => (s === 'imperial' ? m * FT_PER_M : m)
export const elevationUnit = (s: UnitSystem) => (s === 'imperial' ? 'ft' : 'm')
export const kgToWeight = (kg: number, s: UnitSystem) => (s === 'imperial' ? kg * LB_PER_KG : kg)
export const weightToKg = (v: number, s: UnitSystem) => (s === 'imperial' ? v / LB_PER_KG : v)
export const weightUnit = (s: UnitSystem) => (s === 'imperial' ? 'lb' : 'kg')

export const formatDistance = (m: number, s: UnitSystem) =>
  `${metersToDistance(m, s).toFixed(1)} ${distanceUnit(s)}`
export const formatElevation = (m: number, s: UnitSystem) =>
  `${Math.round(metersToElevation(m, s))} ${elevationUnit(s)}`

/** "4:07" or "1:02:03"; negative or non-finite input shows "0:00". */
export function formatDuration(s: number): string {
  const total = Number.isFinite(s) && s > 0 ? Math.floor(s) : 0
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const sec = total % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`
}
