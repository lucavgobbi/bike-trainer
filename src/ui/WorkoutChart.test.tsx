import { cleanup, render } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import { flatten, totalDurationS } from '../workout/timeline'
import type { Workout } from '../workout/types'
import { WorkoutChart } from './WorkoutChart'

afterEach(cleanup)

const w: Workout = {
  id: 'w',
  name: 'w',
  blocks: [
    { kind: 'ramp', durationS: 60, fromPct: 50, toPct: 100 },
    { kind: 'repeat', count: 2, steps: [{ kind: 'steady', durationS: 30, targetPct: 200 }, { kind: 'free', durationS: 30 }] },
  ],
}
const timeline = flatten(w)
const total = totalDurationS(w)

test('draws one shape per flattened step, with free steps hatched', () => {
  const { container } = render(<WorkoutChart timeline={timeline} totalS={total} ftpW={200} />)
  expect(container.querySelectorAll('[data-step]')).toHaveLength(5)
  expect(container.querySelectorAll('[data-kind="free"]')).toHaveLength(2)
  expect(container.querySelectorAll('[data-kind="ramp"]')).toHaveLength(1)
  expect(container.querySelector('[data-testid="power-trace"]')).toBeNull()
  expect(container.querySelector('[data-testid="now-line"]')).toBeNull()
})

test('draws the actual-power trace (breaking at missing data) and the now line', () => {
  const trace = new Float32Array(total).fill(NaN)
  trace[0] = 100
  trace[1] = 120
  trace[3] = 150
  const { container, getByTestId } = render(<WorkoutChart timeline={timeline} totalS={total} ftpW={200} trace={trace} traceLen={4} nowS={60} />)
  const d = getByTestId('power-trace').getAttribute('d')!
  expect(d.match(/M/g)).toHaveLength(2) // gap at second 2 starts a new segment
  expect(d).not.toMatch(/NaN/)
  const now = getByTestId('now-line')
  expect(Number(now.getAttribute('x1'))).toBeCloseTo(600 * (60 / total), 1)
  expect(container.querySelectorAll('[data-step]')).toHaveLength(5)
})

test('renders nothing for an empty workout', () => {
  const { container } = render(<WorkoutChart timeline={[]} totalS={0} ftpW={200} />)
  expect(container.querySelector('svg')).toBeNull()
})
