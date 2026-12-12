import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { SimTrainer } from '../devices/sim/simTrainer'
import { useLiveStore } from '../state/liveStore'
import { resetSettingsStore, useSettingsStore } from '../state/settingsStore'
import LiveDashboard from './LiveDashboard'
import SettingsPanel from './SettingsPanel'

beforeEach(() => resetSettingsStore())
afterEach(() => {
  cleanup()
  resetSettingsStore()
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
