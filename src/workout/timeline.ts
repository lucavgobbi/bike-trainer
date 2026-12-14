import type { Step, Workout } from './types'

export const MIN_STEP_S = 1
export const MAX_STEP_S = 14_400
export const MAX_TOTAL_S = 21_600
export const MAX_TARGET_PCT = 300
export const MAX_REPEAT = 50

export interface TimelineStep {
  index: number
  startS: number
  endS: number
  step: Step
  /** e.g. "2/3 · Steady 90%" */
  label: string
}

function describe(step: Step): string {
  switch (step.kind) {
    case 'steady':
      return `Steady ${Math.round(step.targetPct)}%`
    case 'ramp':
      return `Ramp ${Math.round(step.fromPct)}→${Math.round(step.toPct)}%`
    case 'free':
      return 'Free ride'
  }
}

/** Repeats expanded in order, with contiguous start/end times. */
export function flatten(w: Workout): TimelineStep[] {
  const out: TimelineStep[] = []
  let t = 0
  const push = (step: Step, prefix: string) => {
    out.push({ index: out.length, startS: t, endS: t + step.durationS, step, label: prefix + describe(step) })
    t += step.durationS
  }
  for (const block of w.blocks) {
    if (block.kind === 'repeat') {
      for (let i = 1; i <= block.count; i++) for (const s of block.steps) push(s, `${i}/${block.count} · `)
    } else {
      push(block, '')
    }
  }
  return out
}

export function totalDurationS(w: Workout): number {
  let total = 0
  for (const block of w.blocks) {
    if (block.kind === 'repeat') {
      let inner = 0
      for (const s of block.steps) inner += s.durationS
      total += inner * block.count
    } else {
      total += block.durationS
    }
  }
  return total
}

/** The step covering elapsedS; null once elapsedS >= total (or before the start). */
export function stepAt(t: TimelineStep[], elapsedS: number): TimelineStep | null {
  if (!(elapsedS >= 0)) return null
  let lo = 0
  let hi = t.length - 1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    if (elapsedS < t[mid].startS) hi = mid - 1
    else if (elapsedS >= t[mid].endS) lo = mid + 1
    else return t[mid]
  }
  return null
}

/** Target in % FTP at elapsedS within the step; null for free steps. Ramps are linear. */
export function targetPctAt(s: TimelineStep, elapsedS: number): number | null {
  const step = s.step
  if (step.kind === 'free') return null
  if (step.kind === 'steady') return step.targetPct
  const frac = Math.min(1, Math.max(0, (elapsedS - s.startS) / step.durationS))
  return step.fromPct + (step.toPct - step.fromPct) * frac
}

function stepProblems(step: Step, where: string): string[] {
  const out: string[] = []
  if (!(step.durationS >= MIN_STEP_S && step.durationS <= MAX_STEP_S)) {
    out.push(`${where}: duration must be between 1 s and 4 h`)
  }
  const targets = step.kind === 'steady' ? [step.targetPct] : step.kind === 'ramp' ? [step.fromPct, step.toPct] : []
  if (targets.some((p) => !(p >= 0 && p <= MAX_TARGET_PCT))) {
    out.push(`${where}: target must be between 0% and ${MAX_TARGET_PCT}% FTP`)
  }
  return out
}

/** Empty = ok. */
export function validateWorkout(w: Workout): string[] {
  const out: string[] = []
  let steps = 0
  w.blocks.forEach((block, i) => {
    const where = `Block ${i + 1}`
    if (block.kind === 'repeat') {
      if (!Number.isInteger(block.count) || block.count < 1 || block.count > MAX_REPEAT) {
        out.push(`${where}: repeat count must be between 1 and ${MAX_REPEAT}`)
      }
      if (block.steps.length === 0) out.push(`${where}: repeat has no steps`)
      block.steps.forEach((s, j) => out.push(...stepProblems(s, `${where}, step ${j + 1}`)))
      steps += block.steps.length
    } else {
      out.push(...stepProblems(block, where))
      steps++
    }
  })
  if (steps === 0) out.push('Workout needs at least one step')
  const total = totalDurationS(w)
  if (!Number.isFinite(total) || total > MAX_TOTAL_S) out.push('Workout is longer than 6 h')
  return out
}
