import type { Block, Workout } from './types'

const min = (m: number) => m * 60
const steady = (m: number, targetPct: number): Block => ({ kind: 'steady', durationS: min(m), targetPct })
const ramp = (m: number, fromPct: number, toPct: number): Block => ({ kind: 'ramp', durationS: min(m), fromPct, toPct })

const rampTestSteps = (): Block[] => {
  const steps: Block[] = []
  for (let pct = 50; pct <= 152; pct += 6) steps.push(steady(1, pct))
  return steps
}

export const BUILT_IN_WORKOUTS: Workout[] = [
  {
    id: 'builtin-endurance-45',
    name: 'Endurance 45',
    builtIn: true,
    blocks: [ramp(5, 45, 65), steady(35, 65), ramp(5, 65, 45)],
  },
  {
    id: 'builtin-sweet-spot-3x10',
    name: 'Sweet Spot 3×10',
    builtIn: true,
    blocks: [
      ramp(10, 45, 70),
      {
        kind: 'repeat',
        count: 3,
        steps: [
          { kind: 'steady', durationS: min(10), targetPct: 90 },
          { kind: 'steady', durationS: min(5), targetPct: 55 },
        ],
      },
      ramp(5, 65, 45),
    ],
  },
  {
    id: 'builtin-vo2-5x3',
    name: 'VO2 Max 5×3',
    builtIn: true,
    blocks: [
      ramp(10, 45, 75),
      {
        kind: 'repeat',
        count: 5,
        steps: [
          { kind: 'steady', durationS: min(3), targetPct: 120 },
          { kind: 'steady', durationS: min(3), targetPct: 50 },
        ],
      },
      ramp(5, 60, 45),
    ],
  },
  {
    id: 'builtin-ramp-test',
    name: 'Ramp Test',
    builtIn: true,
    blocks: [ramp(5, 40, 50), ...rampTestSteps()],
  },
]
