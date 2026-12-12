import type { PowerRange } from './ftms'

export const GRADE_MIN = -10
export const GRADE_MAX = 20
export const DEFAULT_POWER_RANGE: PowerRange = { min: 0, max: 1500, increment: 1 }

/** Clamp a grade (%) to the safe range before it reaches the trainer. NaN → 0. */
export function clampGrade(g: number): number {
  if (Number.isNaN(g)) return 0
  return Math.min(GRADE_MAX, Math.max(GRADE_MIN, g))
}

/** Clamp to the trainer's supported range, then round to the nearest increment. NaN → range.min. */
export function clampTargetPower(w: number, range: PowerRange = DEFAULT_POWER_RANGE): number {
  if (Number.isNaN(w)) return range.min
  const clamped = Math.min(range.max, Math.max(range.min, w))
  const step = range.increment > 0 ? range.increment : 1
  const rounded = range.min + Math.round((clamped - range.min) / step) * step
  return Math.min(range.max, Math.max(range.min, rounded))
}
