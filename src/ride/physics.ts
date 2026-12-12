export const GRAVITY = 9.80665
export const AIR_DENSITY = 1.226
export const DEFAULT_CDA = 0.32
export const DEFAULT_CRR = 0.004
export const DRIVETRAIN_EFFICIENCY = 0.976
export const WHEEL_INERTIA_KG = 0.14
export const MAX_SPEED_MS = 25
export const MAX_POWER_W = 2500
/** Floor on speed when turning power into force, so a standstill doesn't divide by ~0. */
export const V_MIN_MS = 2
export const MAX_SUBSTEP_S = 0.1

export interface PhysicsParams {
  /** Rider + bike, kg. */
  totalMassKg: number
  cda?: number
  crr?: number
}

/**
 * Advance speed (m/s) by dtS (0 < dtS ≤ MAX_SUBSTEP_S) at the given power (W) and grade (%).
 *
 *   θ = atan(grade/100)
 *   F_resist = ½·ρ·CdA·v² + Crr·m·g·cosθ + m·g·sinθ     (negative on descents)
 *   F_drive  = η·P / max(v, V_MIN)
 *   v' = v + dt·(F_drive − F_resist) / (m + m_wheels)
 *
 * Kinetic energy carries over between steps, so coasting decays slowly and descents accelerate.
 */
export function stepSpeed(
  speedMs: number,
  powerW: number,
  gradePct: number,
  dtS: number,
  p: PhysicsParams,
): number {
  const power = Number.isFinite(powerW) ? Math.min(MAX_POWER_W, Math.max(0, powerW)) : 0
  const grade = Number.isFinite(gradePct) ? gradePct : 0
  const v = Number.isFinite(speedMs) ? Math.max(0, speedMs) : 0
  const cda = p.cda ?? DEFAULT_CDA
  const crr = p.crr ?? DEFAULT_CRR
  const m = p.totalMassKg

  const theta = Math.atan(grade / 100)
  const resist =
    0.5 * AIR_DENSITY * cda * v * v + crr * m * GRAVITY * Math.cos(theta) + m * GRAVITY * Math.sin(theta)
  const drive = (DRIVETRAIN_EFFICIENCY * power) / Math.max(v, V_MIN_MS)
  const next = v + (dtS * (drive - resist)) / (m + WHEEL_INERTIA_KG)
  if (!Number.isFinite(next)) return 0
  return Math.min(MAX_SPEED_MS, Math.max(0, next))
}
