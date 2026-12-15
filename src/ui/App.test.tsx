import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { useViewStore } from '../record/viewStore'
import { setRideLibrary, useRideStore } from '../ride/rideStore'
import { demoRoutePoints } from '../route/demo'
import { buildRoute } from '../route/profile'
import { useRouteSelection } from '../route/selection'
import { useLiveStore } from '../state/liveStore'
import { resetSettingsStore, useSettingsStore } from '../state/settingsStore'
import type { RideLibrary } from '../storage/rideLibrary'
import { isWebGlAvailable } from '../world/webgl'
import { createWorldCore } from '../world/worldCore'
import App from './App'
import { useOptionsStore } from './options/optionsStore'
import { rideMeta, rideSamples, START } from './ride.test-util'

vi.mock('../world/webgl', () => ({ isWebGlAvailable: vi.fn<() => boolean>() }))
vi.mock('../world/worldCore', () => ({ createWorldCore: vi.fn<() => unknown>() }))

const emptyLibrary = () =>
  ({ saveMeta: async () => {}, appendSamples: async () => {}, list: async () => [], unfinished: async () => [] }) as unknown as RideLibrary

beforeEach(() => {
  vi.useFakeTimers()
  resetSettingsStore()
  useOptionsStore.setState({ open: false, tab: 'sensors' })
  vi.mocked(isWebGlAvailable).mockReturnValue(false)
})
afterEach(async () => {
  cleanup()
  await useRideStore.getState().stopRide()
  useRideStore.getState().reset()
  setRideLibrary(null)
  useRouteSelection.getState().select(null)
  useViewStore.getState().close()
  for (const kind of ['trainer', 'powerMeter', 'heartRate'] as const) useLiveStore.getState().detach(kind)
  vi.clearAllMocks()
  vi.useRealTimers()
})

const showOptions = (tab: Parameters<ReturnType<typeof useOptionsStore.getState>['show']>[0]) =>
  act(() => useOptionsStore.getState().show(tab))
const closeOptions = () => act(() => useOptionsStore.getState().close())

test('renders the Options button and no stacked panels', () => {
  render(<App />)
  expect(screen.getByRole('button', { name: 'Options' })).toBeInTheDocument()
  expect(screen.queryByRole('heading', { name: 'Bike Trainer' })).toBeNull()
  expect(screen.queryByRole('region', { name: 'Routes' })).toBeNull()
})

test('without Web Bluetooth: notice shown, Pair disabled, simulated enabled', () => {
  vi.stubGlobal('navigator', { ...navigator, bluetooth: undefined })
  render(<App />)
  showOptions('sensors')
  expect(
    screen.getByText(/Bluetooth pairing needs Chrome or Edge on desktop or Android/),
  ).toBeInTheDocument()
  for (const b of screen.getAllByRole('button', { name: 'Pair' })) expect(b).toBeDisabled()
  for (const b of screen.getAllByRole('button', { name: 'Use simulated' })) expect(b).toBeEnabled()
  vi.unstubAllGlobals()
})

test('simulated trainer feeds the Power tile', () => {
  render(<App />)
  showOptions('sensors')
  const row = document.querySelector('[data-kind="trainer"]') as HTMLElement
  fireEvent.click(within(row).getByRole('button', { name: 'Use simulated' }))
  act(() => {
    vi.advanceTimersByTime(2000)
  })
  expect(screen.getByText('150')).toBeInTheDocument()
  expect(screen.getByText('Power · Sim Trainer')).toBeInTheDocument()
})

test('without WebGL the notice shows and the profile, ride HUD and controls stay', async () => {
  const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
  const warns = vi.spyOn(console, 'warn').mockImplementation(() => {})
  // Storage works, so the only status message is the WebGL notice.
  setRideLibrary(emptyLibrary())
  render(<App />)
  expect(screen.getByRole('status', { name: '' })).toHaveTextContent('3D view unavailable')
  expect(screen.getByLabelText('Ride')).toBeInTheDocument()
  expect(screen.getByRole('region', { name: 'Ride controls' })).toBeInTheDocument()
  showOptions('routes')
  fireEvent.click(screen.getByRole('button', { name: 'Ride demo route' }))
  closeOptions()
  expect(screen.getByRole('button', { name: 'Start' })).toBeEnabled()
  expect(document.querySelector('.ep-line')).not.toBeNull()
  expect(screen.getByText('Distance · Ride physics')).toBeInTheDocument()
  // start a simulated ride: the notice stays, the ride runs, nothing is logged
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Start' }))
  })
  await act(() => vi.advanceTimersByTimeAsync(2000))
  expect(useRideStore.getState().snapshot.status).toBe('riding')
  expect(screen.getByRole('status')).toHaveTextContent('3D view unavailable')
  expect(screen.getByRole('button', { name: 'Stop' })).toBeInTheDocument()
  expect(screen.getByText('Elapsed · Ride physics')).toBeInTheDocument()
  expect(errors).not.toHaveBeenCalled()
  expect(warns).not.toHaveBeenCalled()
  errors.mockRestore()
  warns.mockRestore()
})

/** A ride in progress over a mocked 3D view, with the world canvas element it draws into. */
async function rideWithWorld() {
  vi.mocked(isWebGlAvailable).mockReturnValue(true)
  vi.mocked(createWorldCore).mockImplementation(
    () => ({ setRoute: vi.fn<() => void>(), setEngine: vi.fn<() => void>(), dispose: vi.fn<() => void>() }) as never,
  )
  setRideLibrary(emptyLibrary())
  // no power source here: without this the ride would auto-pause after 3 s and the test would not be about Options
  useSettingsStore.setState({ hydrated: true, autoPauseRoute: false })
  act(() => useRouteSelection.getState().select(buildRoute('Demo route', demoRoutePoints())))
  render(<App />)
  await act(async () => {})
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Start' }))
  })
  await act(() => vi.advanceTimersByTimeAsync(2000))
  expect(useRideStore.getState().snapshot.status).toBe('riding')
  const canvas = document.querySelector('.world-canvas')
  expect(canvas).not.toBeNull()
  return canvas
}

test('opening Options and switching tabs mid-ride keeps the ride and the same world canvas', async () => {
  const canvas = await rideWithWorld()
  fireEvent.click(screen.getByRole('button', { name: 'Options' }))
  expect(screen.getByRole('dialog', { name: 'Options' })).toBeInTheDocument()
  for (const name of ['Display', 'Advanced', 'History']) {
    fireEvent.click(screen.getByRole('tab', { name }))
    await act(() => vi.advanceTimersByTimeAsync(500))
  }
  fireEvent.click(screen.getByRole('button', { name: 'Close Options' }))
  await act(() => vi.advanceTimersByTimeAsync(500))
  expect(useOptionsStore.getState().open).toBe(false)
  expect(useRideStore.getState().snapshot.status).toBe('riding')
  expect(document.querySelector('.world-canvas')).toBe(canvas)
  expect(createWorldCore).toHaveBeenCalledTimes(1)
})

test('changing the HUD layout mid-ride keeps the same world canvas', async () => {
  const canvas = await rideWithWorld()
  for (const hudLayout of ['top', 'bottom', 'split'] as const) {
    act(() => useSettingsStore.getState().update({ hudLayout }))
    expect(document.querySelector('.world-canvas')).toBe(canvas)
  }
  act(() => useSettingsStore.getState().update({ hudSize: 'lg' }))
  expect(document.querySelector('.world-canvas')).toBe(canvas)
  expect(useRideStore.getState().snapshot.status).toBe('riding')
  expect(createWorldCore).toHaveBeenCalledTimes(1)
})

test('Start with nothing selected opens Options on Routes', () => {
  render(<App />)
  const start = screen.getByRole('button', { name: 'Start' })
  expect(start).toBeEnabled()
  fireEvent.click(start)
  expect(useOptionsStore.getState()).toMatchObject({ open: true, tab: 'routes' })
  expect(screen.getByRole('tab', { name: 'Routes' })).toHaveAttribute('aria-selected', 'true')
  expect(useRideStore.getState().snapshot.status).toBe('idle')
})

test('opening a ride from History closes Options and shows the summary card', async () => {
  const meta = rideMeta({ id: 'a', name: 'Ride a', startT: START, endT: START + 30_000, distanceM: 300 })
  const samples = rideSamples(30)
  setRideLibrary({
    saveMeta: async () => {},
    appendSamples: async () => {},
    list: async () => [meta],
    unfinished: async () => [],
    load: async () => ({ meta, samples }),
  } as unknown as RideLibrary)
  render(<App />)
  showOptions('history')
  await act(async () => {})
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Open Ride a' }))
  })
  expect(useOptionsStore.getState().open).toBe(false)
  expect(screen.queryByRole('dialog', { name: 'Options' })).toBeNull()
  const card = screen.getByRole('dialog', { name: 'Ride summary' })
  expect(within(card).getByRole('region', { name: 'Ride summary' })).toBeInTheDocument()
  fireEvent.click(within(card).getByRole('button', { name: 'Close Ride summary' }))
  expect(screen.queryByRole('dialog', { name: 'Ride summary' })).toBeNull()
})
