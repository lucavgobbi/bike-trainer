import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { IDLE_SNAPSHOT, useRideStore } from '../ride/rideStore'
import { buildRoute } from '../route/profile'
import { useRouteSelection } from '../route/selection'
import { useLiveStore } from '../state/liveStore'
import { resetSettingsStore } from '../state/settingsStore'
import { BUILT_IN_WORKOUTS } from '../workout/builtins'
import RideControls from './RideControls'
import RideHud from './RideHud'
import { RouteProfile } from './RoutePanel'

const route = buildRoute('r', Array.from({ length: 11 }, (_, i) => ({ lat: i * 0.0009, lon: 0, eleM: 100 + 5 * i })))

beforeEach(() => {
  vi.useFakeTimers()
  resetSettingsStore()
})
afterEach(async () => {
  cleanup()
  await useRideStore.getState().stopRide()
  useRideStore.getState().reset()
  useRideStore.setState({ route: null, workout: null, snapshot: IDLE_SNAPSHOT })
  useRouteSelection.getState().select(null)
  useLiveStore.getState().detach('trainer')
  vi.useRealTimers()
})

const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
const click = (name: string) => act(async () => { fireEvent.click(screen.getByRole('button', { name })) })

test('a route ride shows no workout controls', async () => {
  useRouteSelection.getState().select(route)
  render(<RideControls />)
  await click('Start')
  expect(screen.queryByRole('button', { name: 'Skip step' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Intensity up' })).not.toBeInTheDocument()
  expect(screen.getByText("No trainer connected: resistance won't follow the route")).toBeInTheDocument()
})

test('a workout ride starts the selected workout and shows Skip step and Intensity', async () => {
  useRouteSelection.getState().selectWorkout(BUILT_IN_WORKOUTS[0])
  render(<RideControls />)
  expect(screen.queryByRole('button', { name: 'Skip step' })).not.toBeInTheDocument() // not riding yet
  expect(screen.getByText('No trainer connected: the workout clock waits for it')).toBeInTheDocument()
  await click('Start')
  expect(useRideStore.getState().workout?.id).toBe(BUILT_IN_WORKOUTS[0].id)
  await advance(500)
  expect(screen.getByLabelText('Intensity')).toHaveTextContent('100%')
  await click('Intensity up')
  await advance(500)
  expect(screen.getByLabelText('Intensity')).toHaveTextContent('105%')
  await click('Intensity down')
  await click('Intensity down')
  await advance(500)
  expect(screen.getByLabelText('Intensity')).toHaveTextContent('95%')
  await click('Skip step')
  await advance(500)
  expect(useRideStore.getState().snapshot.workout?.step?.index).toBe(1)
})

test('workout mode hides the grade tiles, the progress line and the elevation profile', async () => {
  useRouteSelection.getState().select(route)
  const { rerender } = render(<><RideHud /><RouteProfile /></>)
  expect(screen.getByText('Grade · Route')).toBeInTheDocument()
  expect(screen.getByText(/of 1\.0 km/)).toBeInTheDocument()
  act(() => useRouteSelection.getState().selectWorkout(BUILT_IN_WORKOUTS[0]))
  rerender(<><RideHud /><RouteProfile /></>)
  expect(screen.queryByText('Grade · Route')).not.toBeInTheDocument()
  expect(screen.queryByText('Trainer grade · Sent to trainer')).not.toBeInTheDocument()
  expect(screen.queryByText(/ of .* km/)).not.toBeInTheDocument()
  expect(screen.queryByRole('img')).not.toBeInTheDocument()
  expect(screen.getByText('Distance · Ride physics')).toBeInTheDocument()
})
