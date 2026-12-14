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

/** The registry has one theme per engine today: give the engines a second one for the duration of a test. */
function withExtraThemes() {
  const originals = ENGINES.map((e) => e.themes)
  ENGINES.forEach((e, i) => {
    ;(e as { themes: readonly object[] }).themes = [...e.themes, { id: `alt${i}`, name: `Alt ${i}`, description: `alt theme of ${e.id}` }]
  })
  return () => ENGINES.forEach((e, i) => ((e as { themes: unknown }).themes = originals[i]))
}

test('theme select lists the chosen engine\'s themes with the chosen description', () => {
  render(<SettingsPanel />)
  const select = screen.getByLabelText('Theme') as HTMLSelectElement
  expect([...select.options].map((o) => o.textContent)).toEqual(ENGINES[0].themes.map((t) => t.name))
  expect(select.value).toBe(ENGINES[0].defaultThemeId)
  expect(screen.getByText(ENGINES[0].themes[0].description)).toBeInTheDocument()
})

test('theme select follows the engine and remembers the theme per engine', () => {
  const restore = withExtraThemes()
  try {
    render(<SettingsPanel />)
    const theme = () => screen.getByLabelText('Theme') as HTMLSelectElement
    const [first, second] = ENGINES
    expect([...theme().options].map((o) => o.value)).toEqual(first.themes.map((t) => t.id))
    fireEvent.change(theme(), { target: { value: 'alt0' } })
    expect(useSettingsStore.getState().graphicsThemes).toEqual({ [first.id]: 'alt0' })
    expect(screen.getByText(`alt theme of ${first.id}`)).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Graphics'), { target: { value: second.id } })
    expect([...theme().options].map((o) => o.value)).toEqual(second.themes.map((t) => t.id))
    expect(theme().value).toBe(second.defaultThemeId) // nothing remembered for it yet
    fireEvent.change(theme(), { target: { value: 'alt1' } })
    expect(useSettingsStore.getState().graphicsThemes).toEqual({ [first.id]: 'alt0', [second.id]: 'alt1' })

    fireEvent.change(screen.getByLabelText('Graphics'), { target: { value: first.id } })
    expect(theme().value).toBe('alt0')
  } finally {
    restore()
  }
})

test('an unknown remembered theme shows the engine default and is left untouched in the store', () => {
  useSettingsStore.setState({ graphicsThemes: { [ENGINES[0].id]: 'gone-theme' } })
  render(<SettingsPanel />)
  expect((screen.getByLabelText('Theme') as HTMLSelectElement).value).toBe(ENGINES[0].defaultThemeId)
  expect(useSettingsStore.getState().graphicsThemes).toEqual({ [ENGINES[0].id]: 'gone-theme' })
})

test('theme select is disabled without WebGL, and while the engine has fewer than two themes', () => {
  const [many, single] = [ENGINES.find((e) => e.themes.length > 1)!, ENGINES.find((e) => e.themes.length < 2)!]
  useSettingsStore.setState({ graphicsEngine: many.id })
  useWorldEngineStore.setState({ webgl: false })
  render(<SettingsPanel />)
  expect(screen.getByLabelText('Theme')).toBeDisabled()
  cleanup()
  useWorldEngineStore.setState({ webgl: true })
  render(<SettingsPanel />)
  expect(screen.getByLabelText('Theme')).toBeEnabled()
  cleanup()
  useSettingsStore.setState({ graphicsEngine: single.id })
  render(<SettingsPanel />)
  expect(screen.getByLabelText('Theme')).toBeDisabled()
})

test('during a fallback the theme description is the running engine\'s theme', () => {
  const [chosen, running] = [ENGINES[0], ENGINES[1]]
  useSettingsStore.setState({ graphicsEngine: chosen.id })
  useWorldEngineStore.setState({ fellBack: true, runningId: running.id })
  render(<SettingsPanel />)
  expect(screen.getByText(running.themes[0].description)).toBeInTheDocument()
  expect(screen.queryByText(chosen.themes[0].description)).not.toBeInTheDocument()
  expect((screen.getByLabelText('Theme') as HTMLSelectElement).value).toBe(chosen.defaultThemeId) // the choice itself is unchanged
})

test('a theme change merges into the latest stored themes, not the render\'s copy', () => {
  const restore = withExtraThemes()
  try {
    render(<SettingsPanel />)
    act(() => useSettingsStore.setState({ graphicsThemes: { other: 'b' } }))
    // the handler runs with whatever the store holds right now
    fireEvent.change(screen.getByLabelText('Theme'), { target: { value: 'alt0' } })
    expect(useSettingsStore.getState().graphicsThemes).toEqual({ other: 'b', [ENGINES[0].id]: 'alt0' })
  } finally {
    restore()
  }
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
