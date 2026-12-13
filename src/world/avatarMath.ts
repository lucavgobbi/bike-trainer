export const WHEEL_RADIUS_M = 0.34
export const CRANK_LENGTH_M = 0.1725
export const MAX_CADENCE_RPM = 200
export const LEAN_GAIN = 1.5
export const MAX_LEAN_RAD = 0.44

const TWO_PI = 2 * Math.PI
const G = 9.80665

/** Sagittal plane: x forward, y up. */
export interface Vec2 {
  x: number
  y: number
}

function wrap2Pi(a: number): number {
  const r = a % TWO_PI
  return r < 0 ? r + TWO_PI : r
}

export function advanceCrank(angleRad: number, rpm: number | null, dtS: number): number {
  if (rpm === null || !Number.isFinite(rpm) || rpm < 0 || !Number.isFinite(dtS)) return angleRad
  const clamped = Math.min(rpm, MAX_CADENCE_RPM)
  return wrap2Pi(angleRad + ((clamped * TWO_PI) / 60) * dtS)
}

export function advanceWheel(angleRad: number, speedMs: number, dtS: number): number {
  if (!Number.isFinite(speedMs) || speedMs <= 0 || !Number.isFinite(dtS)) return angleRad
  return wrap2Pi(angleRad + (speedMs / WHEEL_RADIUS_M) * dtS)
}

export function pitchRad(gradePct: number): number {
  return Number.isFinite(gradePct) ? Math.atan(gradePct / 100) : 0
}

/** Positive = leaning right. The physical banking angle atan(v²κ/g), exaggerated so it reads on screen. */
export function leanRad(speedMs: number, curvaturePerM: number): number {
  if (!Number.isFinite(speedMs) || !Number.isFinite(curvaturePerM)) return 0
  const lean = LEAN_GAIN * Math.atan((speedMs * speedMs * curvaturePerM) / G)
  return Math.max(-MAX_LEAN_RAD, Math.min(MAX_LEAN_RAD, lean))
}

/** Angle 0 = top, increasing clockwise seen from the right with the bike facing +x: bb + L·(sin a, cos a). */
export function pedalPosition(crankAngleRad: number, bb: Vec2, crankLenM: number = CRANK_LENGTH_M): Vec2 {
  return pedalPositionInto(crankAngleRad, bb, { x: 0, y: 0 }, crankLenM)
}

/** Same as pedalPosition, written into `out` (no allocation). */
export function pedalPositionInto(crankAngleRad: number, bb: Vec2, out: Vec2, crankLenM: number = CRANK_LENGTH_M): Vec2 {
  out.x = bb.x + crankLenM * Math.sin(crankAngleRad)
  out.y = bb.y + crankLenM * Math.cos(crankAngleRad)
  return out
}

/** Two-bone IK in the sagittal plane; the knee bends toward +x. */
export function solveKnee(hip: Vec2, foot: Vec2, thighM: number, shinM: number): Vec2 {
  return solveKneeInto(hip, foot, thighM, shinM, { x: 0, y: 0 })
}

/** Same as solveKnee, written into `out` (no allocation; `out` may alias neither hip nor foot). */
export function solveKneeInto(hip: Vec2, foot: Vec2, thighM: number, shinM: number, out: Vec2): Vec2 {
  const dx = foot.x - hip.x
  const dy = foot.y - hip.y
  const raw = Math.hypot(dx, dy)
  const d = Math.min(Math.max(raw, Math.abs(thighM - shinM) + 1e-6), thighM + shinM - 1e-6)
  // u: unit vector hip → foot (straight down if the foot is at the hip)
  const ux = raw > 1e-9 ? dx / raw : 0
  const uy = raw > 1e-9 ? dy / raw : -1
  // n: perpendicular to u with non-negative x
  const nx = uy <= 0 ? -uy : uy
  const ny = uy <= 0 ? ux : -ux
  const a = (thighM * thighM - shinM * shinM + d * d) / (2 * d)
  const h = Math.sqrt(Math.max(0, thighM * thighM - a * a))
  out.x = hip.x + a * ux + h * nx
  out.y = hip.y + a * uy + h * ny
  return out
}
