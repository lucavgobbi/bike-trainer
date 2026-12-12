import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { SimPowerMeter } from '../devices/sim/simPowerMeter'
import { SimTrainer } from '../devices/sim/simTrainer'
import { useRideStore } from '../ride/rideStore'
import { useRouteSelection } from '../route/selection'
import { useLiveStore } from '../state/liveStore'
import { resetSettingsStore, useSettingsStore } from '../state/settingsStore'
import App from './App'

beforeEach(() => {
  vi.useFakeTimers()
  resetSettingsStore()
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
  await click('Ride demo route')
  await click('Start')
  await advance(20_000)
  expect(Number(within(tileOf('Distance · Ride physics')).getByText(/^\d+\.\d+$/).textContent)).toBeGreaterThan(0)
  expect(within(tileOf('Elapsed · Ride physics')).getByText(/^0:(19|20)$/)).toBeInTheDocument()
  expect(screen.getByText('Speed · Ride physics')).toBeInTheDocument()
  expect(Number(screen.getByTestId('rider-marker').getAttribute('cx'))).toBeGreaterThan(0)
  expect(screen.getByRole('slider', { name: 'Grade' })).toBeDisabled()
  expect(screen.getByText('A route ride is controlling the trainer')).toBeInTheDocument()
  expect(trainer.controlMode).toBe('sim')
  await click('Stop')
  await advance(500)
  expect(screen.getByText('Ride stopped')).toBeInTheDocument()
  expect(trainer.gradePercent).toBe(0)
  expect(screen.getByText('Speed · Sim Trainer')).toBeInTheDocument()
  expect(screen.getByRole('slider', { name: 'Grade' })).toBeEnabled()
})

test('no trainer: Start works and the warning shows', async () => {
  await attachSims({ trainer: false })
  render(<App />)
  expect(screen.getByText(/No trainer connected/)).toBeInTheDocument()
  await click('Ride demo route')
  await click('Start')
  await advance(3000)
  expect(within(screen.getByRole('region', { name: 'Ride controls' })).getByRole('button', { name: 'Pause' })).toBeInTheDocument()
})

test('no power source: warning and the rider coasts', async () => {
  await attachSims({ power: false, trainer: false })
  render(<App />)
  expect(screen.getByText("No power: you'll coast")).toBeInTheDocument()
  await click('Ride demo route')
  await click('Start')
  await advance(5000)
  expect(within(tileOf('Distance · Ride physics')).getByText('0.00')).toBeInTheDocument()
})

test('Start is disabled without a selected route', () => {
  render(<App />)
  expect(screen.getByRole('button', { name: 'Start' })).toBeDisabled()
})

test('imperial units show mi and mph during a ride', async () => {
  await attachSims()
  useSettingsStore.getState().update({ unitSystem: 'imperial' })
  render(<App />)
  await click('Ride demo route')
  await click('Start')
  await advance(3000)
  expect(within(tileOf('Distance · Ride physics')).getByText('mi')).toBeInTheDocument()
  expect(within(tileOf('Speed · Ride physics')).getByText('mph')).toBeInTheDocument()
})

test('mid-ride the profile keeps the ridden route and route changes are disabled', async () => {
  await attachSims()
  render(<App />)
  await click('Ride demo route')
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
  expect(screen.getByRole('button', { name: 'Ride demo route' })).toBeDisabled()
  expect(document.querySelector('input[type="file"]')).toBeDisabled()
})
