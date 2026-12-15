import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { useViewStore } from '../record/viewStore'
import { IDLE_SNAPSHOT, useRideStore } from '../ride/rideStore'
import { resetSettingsStore } from '../state/settingsStore'
import App from './App'
import { rideMeta, rideSamples } from './ride.test-util'

beforeEach(resetSettingsStore)
afterEach(() => {
  cleanup()
  useViewStore.getState().close()
  useRideStore.setState({ snapshot: IDLE_SNAPSHOT, lastRide: null, recordingWarning: null })
})

test('a finished ride shows its summary, and Done resets the ride', () => {
  useRideStore.setState({
    snapshot: { ...IDLE_SNAPSHOT, status: 'finished', endReason: 'stopped' },
    lastRide: { meta: rideMeta(), samples: rideSamples(60) },
  })
  render(<App />)
  expect(screen.getByRole('region', { name: 'Ride summary' })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Close Ride summary' }))
  expect(useRideStore.getState().snapshot.status).toBe('idle')
  expect(screen.queryByRole('region', { name: 'Ride summary' })).toBeNull()
})

test('a ride opened from the list shows its summary, and Done just closes it', () => {
  render(<App />)
  expect(screen.queryByRole('region', { name: 'Ride summary' })).toBeNull()
  act(() => useViewStore.getState().open({ meta: rideMeta({ name: 'Old ride' }), samples: rideSamples(60) }))
  expect(screen.getByRole('heading', { name: 'Old ride' })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Close Ride summary' }))
  expect(screen.queryByRole('region', { name: 'Ride summary' })).toBeNull()
  expect(useRideStore.getState().snapshot.status).toBe('idle')
})

test('a recording warning is visible during a ride', () => {
  useRideStore.setState({
    snapshot: { ...IDLE_SNAPSHOT, status: 'riding' },
    recordingWarning: 'Not enough browser storage to save this ride',
  })
  render(<App />)
  expect(screen.getByText('Ride not being saved: Not enough browser storage to save this ride')).toBeInTheDocument()
})
