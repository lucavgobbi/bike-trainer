import { act, cleanup, render, screen } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { afterEach, expect, test } from 'vitest'
import type { WorkoutSnapshot } from '../ride/program'
import { IDLE_SNAPSHOT, useRideStore } from '../ride/rideStore'
import { BUILT_IN_WORKOUTS } from '../workout/builtins'
import { flatten, totalDurationS } from '../workout/timeline'
import { blendHex, contrastRatio } from './contrast'
import { HUD_BG, HUD_BG_ALPHA, HUD_MUTED, HUD_TEXT } from './hudTheme'
import WorkoutHud from './WorkoutHud'

afterEach(() => {
  cleanup()
  useRideStore.setState({ snapshot: IDLE_SNAPSHOT })
})

const workout = BUILT_IN_WORKOUTS[1] // Sweet Spot 3×10
const timeline = flatten(workout)
const totalS = totalDurationS(workout)

function snapshot(o: Partial<WorkoutSnapshot> = {}): WorkoutSnapshot {
  const step = timeline[2]
  return {
    workout,
    timeline,
    totalS,
    clockS: step.startS + 100,
    step,
    next: timeline[3],
    stepLeftS: 125,
    targetW: 180,
    intensityPct: 100,
    ftpW: 200,
    trace: new Float32Array(Math.ceil(totalS)).fill(NaN),
    traceLen: 0,
    waitingForTrainer: false,
    ...o,
  }
}
const show = (w: WorkoutSnapshot) =>
  act(() => useRideStore.setState({ snapshot: { ...IDLE_SNAPSHOT, status: 'riding', mode: 'workout', workout: w } }))

test('renders nothing in route mode', () => {
  const { container } = render(<WorkoutHud />)
  expect(container).toBeEmptyDOMElement()
  act(() => useRideStore.setState({ snapshot: { ...IDLE_SNAPSHOT, status: 'riding' } }))
  expect(container).toBeEmptyDOMElement()
})

test('shows step, target, time left, next step, total left and intensity', () => {
  render(<WorkoutHud />)
  const w = snapshot({ intensityPct: 110 })
  show(w)
  expect(screen.getByText(w.step!.label)).toBeInTheDocument()
  expect(screen.getByText('180 W · 90 %')).toBeInTheDocument()
  expect(screen.getByText('Step time left 2:05')).toBeInTheDocument()
  expect(screen.getByText(`Next: ${timeline[3].label}`)).toBeInTheDocument()
  expect(screen.getByText(`Total time left ${String(Math.floor((totalS - w.clockS) / 60))}:${String(Math.floor(totalS - w.clockS) % 60).padStart(2, '0')}`)).toBeInTheDocument()
  expect(screen.getByText('Intensity 110 %')).toBeInTheDocument()
  expect(screen.queryByText('Waiting for trainer…')).not.toBeInTheDocument()
  expect(screen.getByRole('img', { name: 'Workout chart' })).toBeInTheDocument()
  expect(screen.getByTestId('now-line')).toBeInTheDocument()
})

test('shows the waiting message, free ride and the end', () => {
  render(<WorkoutHud />)
  show(snapshot({ waitingForTrainer: true }))
  expect(screen.getByText('Waiting for trainer…')).toBeInTheDocument()
  show(snapshot({ targetW: null, next: null }))
  expect(screen.getByText('Free ride')).toBeInTheDocument()
  expect(screen.getByText('Next: finish')).toBeInTheDocument()
  show(snapshot({ step: null, next: null, targetW: null, clockS: totalS, stepLeftS: 0 }))
  expect(screen.getByText('Workout complete')).toBeInTheDocument()
  expect(screen.getByText('Total time left 0:00')).toBeInTheDocument()
})

test('draws the actual power trace from the snapshot', () => {
  render(<WorkoutHud />)
  const trace = new Float32Array(Math.ceil(totalS)).fill(NaN)
  trace[0] = 150
  trace[1] = 160
  show(snapshot({ trace, traceLen: 2 }))
  expect(screen.getByTestId('power-trace')).toBeInTheDocument()
})

test('HUD text colours keep the agreed contrast over the brightest scene colour', () => {
  const css = readFileSync('src/ui/WorkoutPanel.css', 'utf8')
  const hud = css.slice(css.indexOf('.workout-hud'))
  expect(hud).toContain(`rgba(11, 13, 16, ${HUD_BG_ALPHA})`)
  expect(hud).toContain(HUD_TEXT)
  expect(hud).toContain(HUD_MUTED)
  const over = blendHex(HUD_BG, '#ffffff', HUD_BG_ALPHA)
  expect(contrastRatio(HUD_TEXT, over)).toBeGreaterThanOrEqual(4.5)
  expect(contrastRatio(HUD_MUTED, over)).toBeGreaterThanOrEqual(4.5)
  expect(hud).toContain('#fbbf24') // waiting message
  expect(contrastRatio('#fbbf24', over)).toBeGreaterThanOrEqual(4.5)
})
