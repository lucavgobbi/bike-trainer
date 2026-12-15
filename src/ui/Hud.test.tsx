import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { IDLE_SNAPSHOT, useRideStore } from '../ride/rideStore'
import { buildRoute } from '../route/profile'
import { useRouteSelection } from '../route/selection'
import { resetSettingsStore, useSettingsStore } from '../state/settingsStore'
import { resetWorldEngineStore, useWorldEngineStore } from '../state/worldEngineStore'
import Hud from './Hud'

const route = buildRoute('r', Array.from({ length: 11 }, (_, i) => ({ lat: i * 0.0009, lon: 0, eleM: 100 + 5 * i })))

const live = (container: HTMLElement) => container.querySelector('.hud-live') as HTMLElement
const rest = (container: HTMLElement) => container.querySelector('.hud-rest') as HTMLElement

beforeEach(() => {
  resetSettingsStore()
  useSettingsStore.setState({ hydrated: true })
})
afterEach(() => {
  cleanup()
  resetSettingsStore()
  resetWorldEngineStore()
  useRideStore.setState({ route: null, snapshot: IDLE_SNAPSHOT })
  useRouteSelection.getState().select(null)
})

describe('Hud layout', () => {
  it('split puts the live tiles on top and the ride tiles at the bottom', () => {
    const { container } = render(<Hud />)
    expect(container.firstElementChild).toHaveClass('hud--split')
    expect(live(container)).toHaveAttribute('data-region', 'top')
    expect(live(container)).toHaveTextContent('Power')
    expect(live(container)).not.toHaveTextContent('Distance')
    expect(rest(container)).toHaveAttribute('data-region', 'bottom')
    expect(rest(container)).toHaveTextContent('Distance')
    expect(rest(container)).not.toHaveTextContent('Power')
  })

  it('top puts everything in the top region', () => {
    useSettingsStore.setState({ hudLayout: 'top' })
    const { container } = render(<Hud />)
    expect(container.firstElementChild).toHaveClass('hud--top')
    expect(live(container)).toHaveAttribute('data-region', 'top')
    expect(rest(container)).toHaveAttribute('data-region', 'top')
    expect(live(container)).toHaveTextContent('Power')
    expect(rest(container)).toHaveTextContent('Distance')
  })

  it('bottom puts everything in the bottom region', () => {
    useSettingsStore.setState({ hudLayout: 'bottom' })
    const { container } = render(<Hud />)
    expect(container.firstElementChild).toHaveClass('hud--bottom')
    expect(live(container)).toHaveAttribute('data-region', 'bottom')
    expect(rest(container)).toHaveAttribute('data-region', 'bottom')
    expect(live(container)).toHaveTextContent('Power')
    expect(rest(container)).toHaveTextContent('Distance')
  })

  it('switching layouts keeps the same DOM nodes and moves only the region', () => {
    const { container } = render(<Hud />)
    const power = screen.getByText(/^Power/).closest('.tile') as HTMLElement
    const distance = screen.getByText(/^Distance/).closest('.tile') as HTMLElement
    for (const layout of ['top', 'bottom', 'split'] as const) {
      act(() => useSettingsStore.setState({ hudLayout: layout }))
      expect(screen.getByText(/^Power/).closest('.tile')).toBe(power)
      expect(screen.getByText(/^Distance/).closest('.tile')).toBe(distance)
      expect(container.firstElementChild).toHaveClass(`hud--${layout}`)
      expect(live(container)).toHaveAttribute('data-region', layout === 'bottom' ? 'bottom' : 'top')
      expect(rest(container)).toHaveAttribute('data-region', layout === 'top' ? 'top' : 'bottom')
    }
  })
})

describe('Hud progress', () => {
  it('keeps the progress chart in its own region apart from the tiles, in every layout', () => {
    useRouteSelection.getState().select(route)
    const { container } = render(<Hud />)
    const progress = container.querySelector('.hud-progress') as HTMLElement
    expect(progress).toHaveTextContent('of 1.0 km')
    expect(rest(container)).not.toHaveTextContent('of 1.0 km')
    for (const layout of ['top', 'bottom', 'split'] as const) {
      act(() => useSettingsStore.setState({ hudLayout: layout }))
      expect(container.querySelector('.hud-progress')).toBe(progress)
    }
  })
})

describe('Hud size and items', () => {
  it('adds the size class', () => {
    useSettingsStore.setState({ hudSize: 'lg' })
    const { container } = render(<Hud />)
    expect(container.firstElementChild).toHaveClass('hud', 'hud--lg')
  })

  it('hides items listed in hudHidden', () => {
    useSettingsStore.setState({ hudHidden: ['cadence'] })
    render(<Hud />)
    expect(screen.queryByText(/^Cadence/)).toBeNull()
    expect(screen.getByText(/^Power/)).toBeInTheDocument()
  })

  it('shows the elevation progress for a route and lets the toggle hide it', () => {
    useRouteSelection.getState().select(route)
    const { rerender } = render(<Hud />)
    expect(screen.getByText(/0\.0 km of 1\.0 km \(0%\)/)).toBeInTheDocument()
    act(() => useSettingsStore.setState({ hudHidden: ['elevation'] }))
    rerender(<Hud />)
    expect(screen.queryByText(/ of 1\.0 km/)).toBeNull()
  })

  it('a workout ride hides grade and the elevation chart even when not hidden by the user', () => {
    useRouteSelection.getState().select(route)
    useRideStore.setState({ route, snapshot: { ...IDLE_SNAPSHOT, status: 'riding', mode: 'workout' } })
    render(<Hud />)
    expect(screen.queryByText(/^Grade ·/)).toBeNull()
    expect(screen.queryByText(/^Trainer grade ·/)).toBeNull()
    expect(screen.queryByText(/ of 1\.0 km/)).toBeNull()
    expect(screen.getByText(/^Distance ·/)).toBeInTheDocument()
  })

  it('a route ride hides the workout panel', () => {
    useRouteSelection.getState().select(route)
    useRideStore.setState({
      route,
      snapshot: { ...IDLE_SNAPSHOT, status: 'riding', mode: 'route', workout: {} as never },
    })
    render(<Hud />)
    expect(screen.queryByLabelText('Workout')).toBeNull()
    expect(screen.getByText(/^Grade ·/)).toBeInTheDocument()
  })

  it('has no Mode line', () => {
    render(<Hud />)
    expect(screen.queryByText(/Mode:/)).toBeNull()
  })
})

describe('Hud frame stats', () => {
  it('shows the FPS readout only with showFrameStats', () => {
    useWorldEngineStore.setState({ stats: { fps: 60, worstMs: 17, engineId: 'modern' } })
    const { rerender } = render(<Hud />)
    expect(screen.queryByLabelText('Frame stats')).toBeNull()
    act(() => useSettingsStore.setState({ showFrameStats: true }))
    rerender(<Hud />)
    expect(screen.getByLabelText('Frame stats')).toHaveTextContent('60 fps')
  })

  it('renders the readout in flow right after the live row, before the other items, for every layout', () => {
    useSettingsStore.setState({ showFrameStats: true })
    useWorldEngineStore.setState({ stats: { fps: 60, worstMs: 17, engineId: 'modern' } })
    const { container } = render(<Hud />)
    const hud = container.firstElementChild as HTMLElement
    expect(hud.firstElementChild).toHaveClass('hud-live')
    expect(hud.firstElementChild?.nextElementSibling).toHaveClass('hud-stats')
    expect([...hud.children].map((c) => c.className)).toEqual(['hud-live', 'hud-stats', 'hud-rest', 'hud-progress'])
  })
})
