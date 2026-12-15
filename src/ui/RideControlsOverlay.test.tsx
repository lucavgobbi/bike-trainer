import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { IDLE_SNAPSHOT, useRideStore } from '../ride/rideStore'
import { buildRoute } from '../route/profile'
import { useRouteSelection } from '../route/selection'
import { resetSettingsStore } from '../state/settingsStore'
import RideControlsOverlay, { CONTROLS_HIDE_MS } from './RideControlsOverlay'

const setStatus = (status: 'idle' | 'riding' | 'paused') =>
  act(() => useRideStore.setState({ snapshot: { ...IDLE_SNAPSHOT, status } }))
const advance = (ms: number) => act(() => void vi.advanceTimersByTime(ms))
const overlay = (container: HTMLElement) => container.querySelector('.ride-controls-overlay') as HTMLElement

beforeEach(() => {
  vi.useFakeTimers()
  resetSettingsStore()
})
afterEach(() => {
  cleanup()
  useRideStore.setState({ route: null, workout: null, snapshot: IDLE_SNAPSHOT })
  useRouteSelection.getState().select(null)
  vi.useRealTimers()
})

describe('RideControlsOverlay', () => {
  it('while riding it is visible at mount and hidden and inert after 3 s', () => {
    setStatus('riding')
    const { container } = render(<RideControlsOverlay />)
    expect(overlay(container)).not.toHaveAttribute('inert')
    advance(CONTROLS_HIDE_MS - 1)
    expect(overlay(container)).not.toHaveAttribute('inert')
    advance(1)
    expect(overlay(container)).toHaveAttribute('inert')
    expect(overlay(container)).toHaveClass('ride-controls-overlay--hidden')
  })

  it('a pointermove reveals it and it hides again 3 s later', () => {
    setStatus('riding')
    const { container } = render(<RideControlsOverlay />)
    advance(CONTROLS_HIDE_MS)
    expect(overlay(container)).toHaveAttribute('inert')
    fireEvent.pointerMove(window)
    expect(overlay(container)).not.toHaveAttribute('inert')
    advance(CONTROLS_HIDE_MS)
    expect(overlay(container)).toHaveAttribute('inert')
  })

  it('never hides while idle or paused', () => {
    const { container } = render(<RideControlsOverlay />)
    advance(10 * CONTROLS_HIDE_MS)
    expect(overlay(container)).not.toHaveAttribute('inert')
    setStatus('paused')
    advance(10 * CONTROLS_HIDE_MS)
    expect(overlay(container)).not.toHaveAttribute('inert')
    expect(screen.getByRole('button', { name: 'Resume' })).toBeInTheDocument()
  })

  it('a key press while hidden reveals the controls and does not press Pause', () => {
    setStatus('riding')
    const pause = vi.fn<() => void>()
    useRideStore.setState({ pauseRide: pause } as never)
    const { container } = render(<RideControlsOverlay />)
    advance(CONTROLS_HIDE_MS)
    expect(overlay(container)).toHaveAttribute('inert')
    fireEvent.keyDown(window, { key: ' ', code: 'Space' })
    expect(overlay(container)).not.toHaveAttribute('inert')
    expect(pause).not.toHaveBeenCalled()
  })

  it('keyboard focus inside keeps the controls visible', () => {
    setStatus('riding')
    const { container } = render(<RideControlsOverlay />)
    const pause = screen.getByRole('button', { name: 'Pause' })
    fireEvent.keyDown(window, { key: 'Tab' })
    act(() => pause.focus())
    advance(10 * CONTROLS_HIDE_MS)
    expect(overlay(container)).not.toHaveAttribute('inert')
    act(() => pause.blur())
    advance(CONTROLS_HIDE_MS)
    expect(overlay(container)).toHaveAttribute('inert')
  })

  it('clicking Start with the mouse, then not moving, hides the controls after 3 s', () => {
    const start = vi.fn<() => void>(() => setStatus('riding'))
    useRouteSelection.getState().select(buildRoute('r', [{ lat: 0, lon: 0, eleM: 0 }, { lat: 0.01, lon: 0, eleM: 0 }]))
    useRideStore.setState({ startRide: start } as never)
    const { container } = render(<RideControlsOverlay />)
    const button = screen.getByRole('button', { name: 'Start' })
    // a mouse click focuses the button (real browsers do), then the Start button is replaced by Pause
    act(() => button.focus())
    fireEvent.pointerDown(button)
    fireEvent.click(button)
    expect(start).toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Pause' })).toBeInTheDocument()
    advance(CONTROLS_HIDE_MS)
    expect(overlay(container)).toHaveAttribute('inert')
  })

  it('removes its listeners on unmount', () => {
    setStatus('riding')
    const { unmount } = render(<RideControlsOverlay />)
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    unmount()
    fireEvent.pointerMove(window)
    advance(CONTROLS_HIDE_MS)
    expect(vi.getTimerCount()).toBe(0)
    expect(errors).not.toHaveBeenCalled()
    errors.mockRestore()
  })
})
