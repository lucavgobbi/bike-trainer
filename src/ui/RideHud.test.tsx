import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { IDLE_SNAPSHOT, useRideStore } from '../ride/rideStore'
import { resetSettingsStore } from '../state/settingsStore'
import RideHud from './RideHud'

beforeEach(() => resetSettingsStore())
afterEach(() => {
  cleanup()
  useRideStore.setState({ route: null, snapshot: IDLE_SNAPSHOT })
})

test('shows grade, trainer grade, distance and elapsed from the snapshot', () => {
  render(<RideHud />)
  act(() => {
    useRideStore.setState({
      snapshot: { ...IDLE_SNAPSHOT, status: 'riding', distanceM: 500, elapsedS: 125, gradePct: 4.96, trainerGradePct: 2 },
    })
  })
  expect(screen.getByText('5.0')).toBeInTheDocument()
  expect(screen.getByText('2.0')).toBeInTheDocument()
  expect(screen.getByText('2:05')).toBeInTheDocument()
  expect(screen.getByText('0.50')).toBeInTheDocument()
})

test('no trainer grade shows a dash', () => {
  render(<RideHud />)
  expect(screen.getByText('Trainer grade · Sent to trainer').closest('.tile')).toHaveTextContent('—')
})

test('hidden items are not rendered', () => {
  render(<RideHud hidden={new Set(['grade', 'elapsed'] as const)} />)
  expect(screen.queryByText(/^Grade ·/)).toBeNull()
  expect(screen.queryByText(/^Elapsed ·/)).toBeNull()
  expect(screen.getByText(/^Distance ·/)).toBeInTheDocument()
})
