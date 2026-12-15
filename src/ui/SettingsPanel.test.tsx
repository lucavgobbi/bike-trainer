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

test('default shows 75 kg; imperial units convert to lb', () => {
  render(<SettingsPanel />)
  expect(riderInput().value).toBe('75')
  expect(screen.getAllByText('kg')).not.toHaveLength(0)
  act(() => useSettingsStore.getState().update({ unitSystem: 'imperial' }))
  expect(riderInput().value).toBe('165.3')
  expect(screen.getAllByText('lb')).not.toHaveLength(0)
})

test('imperial input converts to kg; junk and empty are ignored', () => {
  useSettingsStore.getState().update({ unitSystem: 'imperial' })
  render(<SettingsPanel />)
  fireEvent.change(riderInput(), { target: { value: '165' } })
  expect(useSettingsStore.getState().riderKg).toBeCloseTo(74.84, 2)
  const kg = useSettingsStore.getState().riderKg
  fireEvent.change(riderInput(), { target: { value: 'abc' } })
  fireEvent.change(riderInput(), { target: { value: '' } })
  expect(useSettingsStore.getState().riderKg).toBe(kg)
})

test('bike weight and FTP commit to the store', () => {
  render(<SettingsPanel />)
  fireEvent.change(screen.getByLabelText(/Bike weight/), { target: { value: '9' } })
  fireEvent.change(screen.getByLabelText(/FTP/), { target: { value: '250' } })
  expect(useSettingsStore.getState().bikeKg).toBe(9)
  expect(useSettingsStore.getState().ftpW).toBe(250)
})

test('auto-pause checkbox is on by default and toggles the setting', () => {
  render(<SettingsPanel />)
  const box = screen.getByLabelText('Auto-pause route rides') as HTMLInputElement
  expect(box.checked).toBe(true)
  fireEvent.click(box)
  expect(useSettingsStore.getState().autoPauseRoute).toBe(false)
  expect(box.checked).toBe(false)
  fireEvent.click(box)
  expect(useSettingsStore.getState().autoPauseRoute).toBe(true)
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
