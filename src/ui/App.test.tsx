import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { useLiveStore } from '../state/liveStore'
import App from './App'

beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  cleanup()
  for (const kind of ['trainer', 'powerMeter', 'heartRate'] as const) useLiveStore.getState().detach(kind)
  vi.useRealTimers()
})

test('renders the app heading', () => {
  render(<App />)
  expect(screen.getByRole('heading', { name: 'Bike Trainer' })).toBeInTheDocument()
})

test('without Web Bluetooth: notice shown, Pair disabled, simulated enabled', () => {
  vi.stubGlobal('navigator', { ...navigator, bluetooth: undefined })
  render(<App />)
  expect(
    screen.getByText(/Bluetooth pairing needs Chrome or Edge on desktop or Android/),
  ).toBeInTheDocument()
  for (const b of screen.getAllByRole('button', { name: 'Pair' })) expect(b).toBeDisabled()
  for (const b of screen.getAllByRole('button', { name: 'Use simulated' })) expect(b).toBeEnabled()
  vi.unstubAllGlobals()
})

test('simulated trainer feeds the Power tile', () => {
  render(<App />)
  const row = document.querySelector('[data-kind="trainer"]') as HTMLElement
  fireEvent.click(within(row).getByRole('button', { name: 'Use simulated' }))
  act(() => {
    vi.advanceTimersByTime(2000)
  })
  expect(screen.getByText('150')).toBeInTheDocument()
  expect(screen.getByText('Power · Sim Trainer')).toBeInTheDocument()
})

test('without WebGL the notice shows and the profile, ride HUD and controls stay', () => {
  render(<App />)
  expect(screen.getByRole('status', { name: '' })).toHaveTextContent('3D view unavailable')
  expect(screen.getByLabelText('Ride')).toBeInTheDocument()
  expect(screen.getByRole('region', { name: 'Ride controls' })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Ride demo route' }))
  expect(screen.getByRole('button', { name: 'Start' })).toBeEnabled()
  expect(document.querySelector('.ep-line')).not.toBeNull()
  expect(screen.getByText('Distance · Ride physics')).toBeInTheDocument()
})
