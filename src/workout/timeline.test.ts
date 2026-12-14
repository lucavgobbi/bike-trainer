import { describe, expect, it } from 'vitest'
import { flatten, stepAt, targetPctAt, totalDurationS, validateWorkout } from './timeline'
import type { Workout } from './types'

const repeated: Workout = {
  id: 'r',
  name: 'r',
  blocks: [
    {
      kind: 'repeat',
      count: 3,
      steps: [
        { kind: 'steady', durationS: 60, targetPct: 100 },
        { kind: 'steady', durationS: 30, targetPct: 50 },
      ],
    },
  ],
}

describe('timeline', () => {
  it('flatten expands repeats with contiguous times and labels', () => {
    const t = flatten(repeated)
    expect(t).toHaveLength(6)
    expect(t.map((s) => [s.startS, s.endS])).toEqual([
      [0, 60], [60, 90], [90, 150], [150, 180], [180, 240], [240, 270],
    ])
    expect(t.map((s) => s.index)).toEqual([0, 1, 2, 3, 4, 5])
    expect(t[2].label).toBe('2/3 · Steady 100%')
    expect(totalDurationS(repeated)).toBe(270)
  })

  it('targetPctAt is linear on ramps and null on free steps', () => {
    const w: Workout = {
      id: 'w',
      name: 'w',
      blocks: [
        { kind: 'ramp', durationS: 100, fromPct: 50, toPct: 100 },
        { kind: 'free', durationS: 10 },
      ],
    }
    const t = flatten(w)
    expect(targetPctAt(t[0], 25)).toBe(62.5)
    expect(targetPctAt(t[0], 0)).toBe(50)
    expect(targetPctAt(t[1], 105)).toBeNull()
  })

  it('stepAt finds steps and returns null at the total', () => {
    const t = flatten(repeated)
    expect(stepAt(t, 0)?.index).toBe(0)
    expect(stepAt(t, 59.9)?.index).toBe(0)
    expect(stepAt(t, 60)?.index).toBe(1)
    expect(stepAt(t, 269)?.index).toBe(5)
    expect(stepAt(t, 270)).toBeNull()
    expect(stepAt(t, -1)).toBeNull()
  })

  it('validateWorkout flags bad durations, targets, counts and empties', () => {
    const bad = (blocks: Workout['blocks']) => validateWorkout({ id: 'x', name: 'x', blocks })
    expect(bad([{ kind: 'steady', durationS: 60, targetPct: 90 }])).toEqual([])
    expect(bad([{ kind: 'steady', durationS: 0, targetPct: 90 }]).join()).toMatch(/duration/)
    expect(bad([{ kind: 'steady', durationS: 60, targetPct: 400 }]).join()).toMatch(/target/)
    expect(bad([{ kind: 'ramp', durationS: 60, fromPct: NaN, toPct: 50 }]).join()).toMatch(/target/)
    expect(bad([{ kind: 'repeat', count: 0, steps: [{ kind: 'free', durationS: 5 }] }]).join()).toMatch(/count/)
    expect(bad([{ kind: 'repeat', count: 2, steps: [] }]).join()).toMatch(/no steps/)
    expect(bad([]).join()).toMatch(/at least one step/)
    expect(bad([{ kind: 'free', durationS: 14_400 }, { kind: 'free', durationS: 14_400 }]).join()).toMatch(/6 h/)
  })
})
