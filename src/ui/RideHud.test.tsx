import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { IDLE_SNAPSHOT, useRideStore } from '../ride/rideStore'
import { buildRoute } from '../route/profile'
import { useRouteSelection } from '../route/selection'
import { resetSettingsStore } from '../state/settingsStore'
import RideHud from './RideHud'

const route = buildRoute('r', Array.from({ length: 11 }, (_, i) => ({ lat: i * 0.0009, lon: 0, eleM: 100 + 5 * i })))

beforeEach(() => resetSettingsStore())
afterEach(() => {
  cleanup()
  useRideStore.setState({ route: null, snapshot: IDLE_SNAPSHOT })
  useRouteSelection.getState().select(null)
})

test('shows grade, trainer grade, distance, elapsed and progress from the snapshot', () => {
  useRouteSelection.getState().select(route)
  render(<RideHud />)
  expect(screen.getByText(/0\.0 km of 1\.0 km \(0%\)/)).toBeInTheDocument()
  act(() => {
    useRideStore.setState({
      route,
      snapshot: { ...IDLE_SNAPSHOT, status: 'riding', distanceM: 500, elapsedS: 125, gradePct: 4.96, trainerGradePct: 2 },
    })
  })
  expect(screen.getByText('5.0')).toBeInTheDocument()
  expect(screen.getByText('2.0')).toBeInTheDocument()
  expect(screen.getByText('2:05')).toBeInTheDocument()
  expect(screen.getByText('0.50')).toBeInTheDocument()
  expect(screen.getByText(/0\.5 km of 1\.0 km \(50%\)/)).toBeInTheDocument()
})

test('no trainer grade shows a dash', () => {
  render(<RideHud />)
  expect(screen.getByText('Trainer grade · Sent to trainer').closest('.tile')).toHaveTextContent('—')
})
