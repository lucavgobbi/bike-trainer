import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { resetSettingsStore, useSettingsStore } from '../../state/settingsStore'
import { resetWorldEngineStore, useWorldEngineStore } from '../../state/worldEngineStore'
import { HUD_ITEMS } from '../../storage/settings'
import { ENGINES } from '../../world/engines/registry'
import DisplayTab from './DisplayTab'

beforeEach(() => {
  resetSettingsStore()
  resetWorldEngineStore()
})
afterEach(() => {
  cleanup()
  resetSettingsStore()
  resetWorldEngineStore()
})

test('layout and size radios show the current choice and update the settings', () => {
  render(<DisplayTab />)
  expect(screen.getByRole('radio', { name: 'Split' })).toBeChecked()
  expect(screen.getByRole('radio', { name: 'Medium' })).toBeChecked()
  fireEvent.click(screen.getByRole('radio', { name: 'All on bottom' }))
  fireEvent.click(screen.getByRole('radio', { name: 'Large' }))
  expect(useSettingsStore.getState().hudLayout).toBe('bottom')
  expect(useSettingsStore.getState().hudSize).toBe('lg')
  expect(screen.getByRole('radio', { name: 'All on bottom' })).toBeChecked()
})

test('one checkbox per HUD item; unchecking hides the item, checking brings it back', () => {
  render(<DisplayTab />)
  const group = screen.getByRole('group', { name: 'HUD items' })
  expect(group.querySelectorAll('input[type="checkbox"]')).toHaveLength(HUD_ITEMS.length)
  const cadence = screen.getByRole('checkbox', { name: 'Cadence' })
  expect(cadence).toBeChecked()
  fireEvent.click(cadence)
  expect(useSettingsStore.getState().hudHidden).toEqual(['cadence'])
  expect(cadence).not.toBeChecked()
  fireEvent.click(screen.getByRole('checkbox', { name: 'Elevation chart' }))
  expect(useSettingsStore.getState().hudHidden).toEqual(['cadence', 'elevation'])
  fireEvent.click(cadence)
  expect(useSettingsStore.getState().hudHidden).toEqual(['elevation'])
})

test('3D view checkbox follows show3d', () => {
  render(<DisplayTab />)
  const box = screen.getByRole('checkbox', { name: '3D view' })
  expect(box).toBeChecked()
  fireEvent.click(box)
  expect(useSettingsStore.getState().show3d).toBe(false)
})

test('units buttons switch the unit system', () => {
  render(<DisplayTab />)
  expect(screen.getByRole('button', { name: 'Metric' })).toHaveAttribute('aria-pressed', 'true')
  fireEvent.click(screen.getByRole('button', { name: 'Imperial' }))
  expect(useSettingsStore.getState().unitSystem).toBe('imperial')
})

test('graphics select lists the engines by name with the chosen description', () => {
  render(<DisplayTab />)
  const select = screen.getByLabelText('Graphics') as HTMLSelectElement
  expect([...select.options].map((o) => o.textContent)).toEqual(ENGINES.map((e) => e.name))
  expect(screen.getByText(ENGINES[0].description)).toBeInTheDocument()
})

test('changing the graphics select updates graphicsEngine', () => {
  const spy = vi.spyOn(useSettingsStore.getState(), 'update')
  useSettingsStore.setState({ update: spy })
  render(<DisplayTab />)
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
  render(<DisplayTab />)
  const select = screen.getByLabelText('Theme') as HTMLSelectElement
  expect([...select.options].map((o) => o.textContent)).toEqual(ENGINES[0].themes.map((t) => t.name))
  expect(select.value).toBe(ENGINES[0].defaultThemeId)
  expect(screen.getByText(ENGINES[0].themes[0].description)).toBeInTheDocument()
})

test('theme select follows the engine and remembers the theme per engine', () => {
  const restore = withExtraThemes()
  try {
    render(<DisplayTab />)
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
  render(<DisplayTab />)
  expect((screen.getByLabelText('Theme') as HTMLSelectElement).value).toBe(ENGINES[0].defaultThemeId)
  expect(useSettingsStore.getState().graphicsThemes).toEqual({ [ENGINES[0].id]: 'gone-theme' })
})

test('theme select is disabled without WebGL, and while the engine has fewer than two themes', () => {
  const [many, single] = [ENGINES.find((e) => e.themes.length > 1)!, ENGINES.find((e) => e.themes.length < 2)!]
  useSettingsStore.setState({ graphicsEngine: many.id })
  useWorldEngineStore.setState({ webgl: false })
  render(<DisplayTab />)
  expect(screen.getByLabelText('Theme')).toBeDisabled()
  cleanup()
  useWorldEngineStore.setState({ webgl: true })
  render(<DisplayTab />)
  expect(screen.getByLabelText('Theme')).toBeEnabled()
  cleanup()
  useSettingsStore.setState({ graphicsEngine: single.id })
  render(<DisplayTab />)
  expect(screen.getByLabelText('Theme')).toBeDisabled()
})

test('during a fallback the theme description is the running engine\'s theme', () => {
  const [chosen, running] = [ENGINES[0], ENGINES[1]]
  useSettingsStore.setState({ graphicsEngine: chosen.id })
  useWorldEngineStore.setState({ fellBack: true, runningId: running.id })
  render(<DisplayTab />)
  expect(screen.getByText(running.themes[0].description)).toBeInTheDocument()
  expect(screen.queryByText(chosen.themes[0].description)).not.toBeInTheDocument()
  expect((screen.getByLabelText('Theme') as HTMLSelectElement).value).toBe(chosen.defaultThemeId) // the choice itself is unchanged
})

test('a theme change merges into the latest stored themes, not the render\'s copy', () => {
  const restore = withExtraThemes()
  try {
    render(<DisplayTab />)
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
  render(<DisplayTab />)
  expect(screen.getByText(`${ENGINES[0].name} graphics couldn't start; using 90s games.`)).toBeInTheDocument()
})

test('no fallback line normally', () => {
  render(<DisplayTab />)
  expect(screen.queryByText(/couldn't start/)).toBeNull()
})

test('graphics select is disabled with a notice without WebGL', () => {
  useWorldEngineStore.setState({ webgl: false })
  render(<DisplayTab />)
  expect(screen.getByLabelText('Graphics')).toBeDisabled()
  expect(screen.getByText('3D view unavailable in this browser.')).toBeInTheDocument()
})
