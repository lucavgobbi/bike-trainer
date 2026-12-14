import { describe, expect, it } from 'vitest'
import { BUILT_IN_WORKOUTS } from './builtins'
import { flatten, totalDurationS, validateWorkout } from './timeline'

describe('built-in workouts', () => {
  it('have the expected ids, flagged built-in, and validate clean', () => {
    expect(BUILT_IN_WORKOUTS.map((w) => w.id)).toEqual([
      'builtin-endurance-45',
      'builtin-sweet-spot-3x10',
      'builtin-vo2-5x3',
      'builtin-ramp-test',
    ])
    for (const w of BUILT_IN_WORKOUTS) {
      expect(w.builtIn).toBe(true)
      expect(validateWorkout(w)).toEqual([])
    }
  })

  it('Endurance 45 totals 2 700 s', () => {
    expect(totalDurationS(BUILT_IN_WORKOUTS[0])).toBe(2700)
  })

  it('Ramp Test rises 6 % per minute from 50 % to 152 %', () => {
    const steps = flatten(BUILT_IN_WORKOUTS[3]).filter((s) => s.step.kind === 'steady')
    const pcts = steps.map((s) => (s.step.kind === 'steady' ? s.step.targetPct : NaN))
    expect(pcts[0]).toBe(50)
    expect(pcts[pcts.length - 1]).toBe(152)
    expect(pcts.slice(1).every((p, i) => p - pcts[i] === 6)).toBe(true)
    expect(steps.every((s) => s.step.durationS === 60)).toBe(true)
  })
})
