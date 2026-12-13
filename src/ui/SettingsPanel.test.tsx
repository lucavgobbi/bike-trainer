import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { SimTrainer } from '../devices/sim/simTrainer'
import { useLiveStore } from '../state/liveStore'
import { resetSettingsStore, useSettingsStore } from '../state/settingsStore'
import { resetWorldEngineStore, useWorldEngineStore } from '../state/worldEngineStore'
import { ENGINES } from '../world/engines/registry'
import LiveDashboard from './LiveDashboard'
import SettingsPanel from './SettingsPanel'

beforeEach(() => {
  resetSettingsStore()
  resetWorldEngineStore()
})
afterEach(() => {
  cleanup()
  resetSettingsStore()
  resetWorldEngineStore()
  vi.useRealTimers()
})

const riderInput = () => screen.getByLabelText(/Rider weight/) as HTMLInputElement

test('default shows 75 kg; imperial toggle converts to lb', () => {
  render(<SettingsPanel />)
  expect(riderInput().value).toBe('75')
  expect(screen.getAllByText('kg')).not.toHaveLength(0)
  fireEvent.click(screen.getByRole('button', { name: 'Imperial' }))
  expect(riderInput().value).toBe('165.3')
  expect(screen.getAllByText('lb')).not.toHaveLength(0)
  expect(useSettingsStore.getState().unitSystem).toBe('imperial')
})

test('imperial input converts to kg; junk and empty are ignored', () => {
  render(<SettingsPanel />)
  fireEvent.click(screen.getByRole('button', { name: 'Imperial' }))
  fireEvent.change(riderInput(), { target: { value: '165' } })
  expect(useSettingsStore.getState().riderKg).toBeCloseTo(74.84, 2)
  const kg = useSettingsStore.getState().riderKg
  fireEvent.change(riderInput(), { target: { value: 'abc' } })
  fireEvent.change(riderInput(), { target: { value: '' } })
  expect(useSettingsStore.getState().riderKg).toBe(kg)
})

test('difficulty slider updates the store', () => {
  render(<SettingsPanel />)
  fireEvent.change(screen.getByLabelText(/Trainer difficulty/), { target: { value: '50' } })
  expect(useSettingsStore.getState().trainerDifficultyPct).toBe(50)
})

test('storageError shows the not-saved message', () => {
  useSettingsStore.setState({ storageError: "Settings can't be saved in this browser" })
  render(<SettingsPanel />)
  expect(screen.getByText(/can't be saved/)).toBeInTheDocument()
})

test('speed tile follows the unit system', async () => {
  vi.useFakeTimers()
  useSettingsStore.setState({ unitSystem: 'imperial' })
  const t = new SimTrainer()
  await t.connect()
  useLiveStore.getState().attach(t)
  useLiveStore.setState({ latest: { trainer: { reading: { speedKmh: 32.18688 }, at: Date.now() } } })
  render(<LiveDashboard />)
  act(() => {
    vi.advanceTimersByTime(300)
  })
  expect(screen.getByText('20.0')).toBeInTheDocument()
  expect(screen.getByText('mph')).toBeInTheDocument()
  useLiveStore.getState().detach('trainer')
})

test('graphics select lists the engines by name with the chosen description', () => {
  render(<SettingsPanel />)
  const select = screen.getByLabelText('Graphics') as HTMLSelectElement
  expect([...select.options].map((o) => o.textContent)).toEqual(ENGINES.map((e) => e.name))
  expect(screen.getByText(ENGINES[0].description)).toBeInTheDocument()
})

test('changing the graphics select updates graphicsEngine', () => {
  const spy = vi.spyOn(useSettingsStore.getState(), 'update')
  useSettingsStore.setState({ update: spy })
  render(<SettingsPanel />)
  fireEvent.change(screen.getByLabelText('Graphics'), { target: { value: ENGINES[0].id } })
  expect(spy).toHaveBeenCalledWith({ graphicsEngine: ENGINES[0].id })
})

test('shows the fallback line when the chosen engine fell back', () => {
  useSettingsStore.setState({ graphicsEngine: 'future-engine' })
  useWorldEngineStore.setState({ fellBack: true, runningId: 'retro90s' })
  render(<SettingsPanel />)
  expect(screen.getByText(`${ENGINES[0].name} graphics couldn't start; using 90s games.`)).toBeInTheDocument()
})

test('no fallback line normally', () => {
  render(<SettingsPanel />)
  expect(screen.queryByText(/couldn't start/)).toBeNull()
})

test('graphics select is disabled with a notice without WebGL', () => {
  useWorldEngineStore.setState({ webgl: false })
  render(<SettingsPanel />)
  expect(screen.getByLabelText('Graphics')).toBeDisabled()
  expect(screen.getByText('3D view unavailable in this browser.')).toBeInTheDocument()
})
