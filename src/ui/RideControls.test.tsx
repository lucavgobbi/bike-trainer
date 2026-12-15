import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { SimPowerMeter } from '../devices/sim/simPowerMeter'
import { SimTrainer } from '../devices/sim/simTrainer'
import { useRideStore } from '../ride/rideStore'
import { useRouteSelection } from '../route/selection'
import { useLiveStore } from '../state/liveStore'
import { resetSettingsStore, useSettingsStore } from '../state/settingsStore'
import App from './App'
import { useOptionsStore, type OptionsTabId } from './options/optionsStore'

beforeEach(() => {
  vi.useFakeTimers()
  resetSettingsStore()
  useOptionsStore.setState({ open: false, tab: 'sensors' })
})
afterEach(async () => {
  cleanup()
  await useRideStore.getState().stopRide()
  useRideStore.getState().reset()
  useRouteSelection.getState().select(null)
  for (const kind of ['trainer', 'powerMeter', 'heartRate'] as const) useLiveStore.getState().detach(kind)
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

const tileOf = (source: string) => screen.getByText(source).closest('.tile') as HTMLElement
const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
const click = (name: string) => act(async () => { fireEvent.click(screen.getByRole('button', { name })) })
const showTab = (tab: OptionsTabId) => act(() => useOptionsStore.getState().show(tab))
/** The demo route button lives in Options, on the Routes tab. */
async function pickDemoRoute() {
  showTab('routes')
  await click('Ride demo route')
  act(() => useOptionsStore.getState().close())
}

async function attachSims(opts: { trainer?: boolean; power?: boolean } = {}) {
  const trainer = new SimTrainer()
  if (opts.trainer !== false) {
    await trainer.connect()
    useLiveStore.getState().attach(trainer)
  }
  if (opts.power !== false) {
    const pm = new SimPowerMeter()
    await pm.connect()
    useLiveStore.getState().attach(pm)
  }
  return trainer
}

test('ride with simulated devices, then stop', async () => {
  const trainer = await attachSims()
  render(<App />)
  await pickDemoRoute()
  await click('Start')
  await advance(20_000)
  expect(Number(within(tileOf('Distance · Ride physics')).getByText(/^\d+\.\d+$/).textContent)).toBeGreaterThan(0)
  expect(within(tileOf('Elapsed · Ride physics')).getByText(/^0:(19|20)$/)).toBeInTheDocument()
  expect(screen.getByText('Speed · Ride physics')).toBeInTheDocument()
  expect(Number(screen.getByTestId('rider-marker').getAttribute('cx'))).toBeGreaterThan(0)
  showTab('advanced')
  expect(screen.getByRole('slider', { name: 'Grade' })).toBeDisabled()
  expect(screen.getByText('A route ride is controlling the trainer')).toBeInTheDocument()
  expect(trainer.controlMode).toBe('sim')
  await click('Stop')
  await advance(500)
  expect(screen.getByText('Ride stopped')).toBeInTheDocument()
  expect(trainer.gradePercent).toBe(0)
  expect(screen.getByText('Speed · Sim Trainer')).toBeInTheDocument()
  expect(screen.getByRole('slider', { name: 'Grade' })).toBeEnabled()
  act(() => useOptionsStore.getState().close())
})

test('no trainer: Start works and the warning shows', async () => {
  await attachSims({ trainer: false })
  render(<App />)
  expect(screen.getByText(/No trainer connected/)).toBeInTheDocument()
  await pickDemoRoute()
  await click('Start')
  await advance(3000)
  expect(within(screen.getByRole('region', { name: 'Ride controls' })).getByRole('button', { name: 'Pause' })).toBeInTheDocument()
})

test('no power source: warning and the rider coasts', async () => {
  await attachSims({ power: false, trainer: false })
  render(<App />)
  expect(screen.getByText("No power: you'll coast")).toBeInTheDocument()
  await pickDemoRoute()
  await click('Start')
  await advance(5000)
  expect(within(tileOf('Distance · Ride physics')).getByText('0.00')).toBeInTheDocument()
})

test('Start without a selected route opens Options on Routes instead of starting', () => {
  render(<App />)
  const start = screen.getByRole('button', { name: 'Start' })
  expect(start).toHaveAttribute('title', 'Choose a route or a workout first')
  fireEvent.click(start)
  expect(useOptionsStore.getState()).toMatchObject({ open: true, tab: 'routes' })
  expect(useRideStore.getState().snapshot.status).toBe('idle')
})

test('imperial units show mi and mph during a ride', async () => {
  await attachSims()
  useSettingsStore.getState().update({ unitSystem: 'imperial' })
  render(<App />)
  await pickDemoRoute()
  await click('Start')
  await advance(3000)
  expect(within(tileOf('Distance · Ride physics')).getByText('mi')).toBeInTheDocument()
  expect(within(tileOf('Speed · Ride physics')).getByText('mph')).toBeInTheDocument()
})

test('mid-ride the profile keeps the ridden route and route changes are disabled', async () => {
  await attachSims()
  render(<App />)
  await pickDemoRoute()
  await click('Start')
  await advance(2000)
  const before = document.querySelector('.ep-line')?.getAttribute('d')
  act(() => {
    useRouteSelection.getState().select({
      ...useRouteSelection.getState().route!,
      samples: useRouteSelection.getState().route!.samples.slice(0, 5),
      lengthM: 40,
      name: 'Other',
    })
  })
  expect(document.querySelector('.ep-line')?.getAttribute('d')).toBe(before)
  showTab('routes')
  expect(screen.getByRole('button', { name: 'Ride demo route' })).toBeDisabled()
  expect(document.querySelector('input[type="file"]')).toBeDisabled()
})
