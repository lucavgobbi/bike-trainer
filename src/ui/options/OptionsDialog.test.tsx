import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { useLiveStore } from '../../state/liveStore'
import { resetSettingsStore, useSettingsStore } from '../../state/settingsStore'
import { resetWorldEngineStore } from '../../state/worldEngineStore'
import App from '../App'
import OptionsDialog from './OptionsDialog'
import { OPTIONS_TABS, useOptionsStore } from './optionsStore'

beforeEach(() => {
  resetSettingsStore()
  resetWorldEngineStore()
  useOptionsStore.setState({ open: false, tab: 'about' })
})
afterEach(() => {
  cleanup()
  resetSettingsStore()
  for (const kind of ['trainer', 'powerMeter', 'heartRate'] as const) useLiveStore.getState().detach(kind)
  useOptionsStore.setState({ open: false, tab: 'about' })
})

const dialog = () => screen.getByRole('dialog', { name: 'Options' })
const panel = () => within(screen.getByRole('tabpanel'))
const openTab = (name: string) => fireEvent.click(screen.getByRole('tab', { name }))
const cancel = (el: HTMLElement) => fireEvent(el, new Event('cancel', { cancelable: true }))

test('the Options button opens the dialog; the close button closes it', () => {
  render(<App />)
  expect(screen.queryByRole('dialog', { name: 'Options' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Options' }))
  expect(dialog()).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Close Options' }))
  expect(screen.queryByRole('dialog', { name: 'Options' })).toBeNull()
  expect(useOptionsStore.getState().open).toBe(false)
})

test('Esc and a backdrop click close it', () => {
  render(<OptionsDialog />)
  act(() => useOptionsStore.getState().show())
  cancel(dialog())
  expect(useOptionsStore.getState().open).toBe(false)
  act(() => useOptionsStore.getState().show())
  fireEvent.click(dialog()) // the dialog element itself is the backdrop
  expect(useOptionsStore.getState().open).toBe(false)
  act(() => useOptionsStore.getState().show())
  fireEvent.click(screen.getByRole('tabpanel')) // inside the dialog: stays open
  expect(useOptionsStore.getState().open).toBe(true)
})

test('the tabs appear in order and arrow keys, Home and End move the selection', () => {
  render(<OptionsDialog />)
  act(() => useOptionsStore.getState().show())
  const tabs = screen.getAllByRole('tab')
  expect(tabs.map((t) => t.textContent)).toEqual(['About', 'Info', 'Sensors', 'Display', 'Routes', 'Workouts', 'History', 'General', 'Advanced'])
  expect(tabs.map((t) => t.textContent)).toEqual(OPTIONS_TABS.map((t) => t.label))
  expect(tabs[0]).toHaveAttribute('aria-selected', 'true')
  fireEvent.keyDown(tabs[0], { key: 'ArrowRight' })
  expect(screen.getByRole('tab', { name: 'Info' })).toHaveAttribute('aria-selected', 'true')
  expect(screen.getByRole('tab', { name: 'Info' })).toHaveFocus()
  fireEvent.keyDown(screen.getByRole('tab', { name: 'Info' }), { key: 'ArrowLeft' })
  fireEvent.keyDown(screen.getByRole('tab', { name: 'About' }), { key: 'ArrowLeft' })
  expect(screen.getByRole('tab', { name: 'Advanced' })).toHaveAttribute('aria-selected', 'true')
  fireEvent.keyDown(screen.getByRole('tab', { name: 'Advanced' }), { key: 'Home' })
  expect(screen.getByRole('tab', { name: 'About' })).toHaveAttribute('aria-selected', 'true')
  fireEvent.keyDown(screen.getByRole('tab', { name: 'About' }), { key: 'End' })
  expect(screen.getByRole('tab', { name: 'Advanced' })).toHaveAttribute('aria-selected', 'true')
  expect(screen.getByRole('tab', { name: 'About' })).toHaveAttribute('tabindex', '-1')
})

test('Up and Down arrows move through the vertical tab rail', () => {
  render(<OptionsDialog />)
  act(() => useOptionsStore.getState().show())
  expect(screen.getByRole('tablist')).toHaveAttribute('aria-orientation', 'vertical')
  fireEvent.keyDown(screen.getByRole('tab', { name: 'About' }), { key: 'ArrowDown' })
  expect(screen.getByRole('tab', { name: 'Info' })).toHaveAttribute('aria-selected', 'true')
  fireEvent.keyDown(screen.getByRole('tab', { name: 'Info' }), { key: 'ArrowUp' })
  expect(screen.getByRole('tab', { name: 'About' })).toHaveAttribute('aria-selected', 'true')
})

test('the last tab is remembered when the dialog is reopened', () => {
  render(<OptionsDialog />)
  act(() => useOptionsStore.getState().show())
  openTab('General')
  act(() => useOptionsStore.getState().close())
  act(() => useOptionsStore.getState().show())
  expect(screen.getByRole('tab', { name: 'General' })).toHaveAttribute('aria-selected', 'true')
})

test('About is the default first tab with the GitHub link, the coffee link and the Toronto line', () => {
  useOptionsStore.setState({ open: false, tab: 'about' })
  render(<OptionsDialog />)
  act(() => useOptionsStore.getState().show())
  expect(screen.getByRole('tab', { name: 'About' })).toHaveAttribute('aria-selected', 'true')
  const p = panel()
  expect(p.getByRole('heading', { name: 'Bike Trainer' })).toBeInTheDocument()
  expect(p.getByRole('link', { name: 'View on GitHub' })).toHaveAttribute('href', 'https://github.com/lucavgobbi/bike-trainer')
  expect(p.getByRole('link', { name: /Buy me a coffee/ })).toHaveAttribute('href', 'https://www.buymeacoffee.com/lucavgobbi')
  expect(p.getByText('🇨🇦 Proudly vibe coded in Toronto')).toBeInTheDocument()
})

test('Sensors has the pair buttons, trainer difficulty and the simulated rider once a sim is attached', () => {
  render(<OptionsDialog />)
  act(() => useOptionsStore.getState().show('sensors'))
  expect(panel().getAllByRole('button', { name: 'Pair' }).length).toBeGreaterThan(0)
  fireEvent.change(panel().getByLabelText(/Trainer difficulty/), { target: { value: '50' } })
  expect(useSettingsStore.getState().trainerDifficultyPct).toBe(50)
  expect(panel().queryByRole('region', { name: 'Simulation controls' })).toBeNull()
  const row = document.querySelector('[data-kind="trainer"]') as HTMLElement
  fireEvent.click(within(row).getByRole('button', { name: 'Use simulated' }))
  expect(panel().getByRole('region', { name: 'Simulation controls' })).toBeInTheDocument()
})

test('Display has layout, size, item checkboxes, engine, 3D view and units, and changes reach the settings', () => {
  render(<OptionsDialog />)
  act(() => useOptionsStore.getState().show('display'))
  const p = panel()
  expect(p.getByRole('radiogroup', { name: 'HUD layout' })).toBeInTheDocument()
  expect(p.getByRole('radiogroup', { name: 'HUD size' })).toBeInTheDocument()
  for (const name of ['Power', 'Cadence', 'Speed', 'Heart rate', 'Grade', 'Trainer grade', 'Distance', 'Elapsed', 'Elevation chart', 'Workout panel', '3D view']) {
    expect(p.getByRole('checkbox', { name })).toBeInTheDocument()
  }
  expect(p.getByLabelText('Graphics')).toBeInTheDocument()
  expect(p.getByRole('radiogroup', { name: 'Units' })).toBeInTheDocument()
  fireEvent.click(p.getByRole('radio', { name: 'All on top' }))
  fireEvent.click(p.getByRole('radio', { name: 'Small' }))
  fireEvent.click(p.getByRole('checkbox', { name: 'Speed' }))
  fireEvent.click(p.getByRole('checkbox', { name: '3D view' }))
  fireEvent.click(p.getByRole('radio', { name: 'Imperial' }))
  expect(useSettingsStore.getState()).toMatchObject({
    hudLayout: 'top',
    hudSize: 'sm',
    hudHidden: ['speed'],
    show3d: false,
    unitSystem: 'imperial',
  })
})

test('Routes has the upload control', () => {
  render(<OptionsDialog />)
  act(() => useOptionsStore.getState().show('routes'))
  expect(panel().getByLabelText('Upload GPX route')).toBeInTheDocument()
  expect(panel().getByRole('button', { name: 'Ride demo route' })).toBeInTheDocument()
})

test('Workouts has New workout', () => {
  render(<OptionsDialog />)
  act(() => useOptionsStore.getState().show('workouts'))
  expect(panel().getByRole('button', { name: 'New workout' })).toBeInTheDocument()
  expect(panel().getByRole('list', { name: 'Workout list' })).toBeInTheDocument()
})

test('History has the rides list', () => {
  render(<OptionsDialog />)
  act(() => useOptionsStore.getState().show('history'))
  expect(panel().getByRole('region', { name: 'Rides' })).toBeInTheDocument()
})

test('General has rider weight, FTP and auto-pause', () => {
  render(<OptionsDialog />)
  act(() => useOptionsStore.getState().show('general'))
  expect(panel().getByLabelText(/Rider weight/)).toBeInTheDocument()
  expect(panel().getByLabelText(/FTP/)).toBeInTheDocument()
  expect(panel().getByLabelText('Auto-pause route rides')).toBeInTheDocument()
})

test('Advanced has the two toggles and the trainer controls; the byte inspector shows only when turned on', () => {
  render(<OptionsDialog />)
  act(() => useOptionsStore.getState().show('advanced'))
  const p = panel()
  expect(p.getByRole('region', { name: 'Trainer controls' })).toBeInTheDocument()
  expect(p.getByRole('checkbox', { name: 'FPS display' })).not.toBeChecked()
  expect(p.queryByText('Byte inspector', { selector: 'summary' })).toBeNull()
  fireEvent.click(p.getByRole('checkbox', { name: 'Byte inspector' }))
  expect(useSettingsStore.getState().showByteInspector).toBe(true)
  expect(p.getByText('Byte inspector', { selector: 'summary' })).toBeInTheDocument()
  fireEvent.click(p.getByRole('checkbox', { name: 'FPS display' }))
  expect(useSettingsStore.getState().showFrameStats).toBe(true)
})

test('a settings save failure shows on every tab', () => {
  useSettingsStore.setState({ storageError: "Settings can't be saved in this browser" })
  render(<OptionsDialog />)
  act(() => useOptionsStore.getState().show('display'))
  expect(screen.getByRole('alert')).toHaveTextContent("can't be saved")
})

test('Info explains every HUD item for route rides and workouts', () => {
  render(<OptionsDialog />)
  act(() => useOptionsStore.getState().show())
  openTab('Info')
  const p = panel()
  expect(p.getByRole('heading', { name: 'What the HUD shows' })).toBeInTheDocument()
  for (const term of [
    'Power (W)', 'Cadence (rpm)', 'Speed', 'Heart rate (bpm)', 'Grade (%), route only', 'Trainer grade (%), route only',
    'Distance', 'Elapsed', 'Elevation, route only', 'Workout, workout only', 'Frame stats',
  ]) {
    expect(p.getByText(term, { selector: 'dt' })).toBeInTheDocument()
  }
})
