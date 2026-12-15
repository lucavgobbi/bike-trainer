/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { act, cleanup, render, screen } from '@testing-library/react'
import { StrictMode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { resetSettingsStore, useSettingsStore } from '../state/settingsStore'
import { resetWorldEngineStore, useWorldEngineStore } from '../state/worldEngineStore'
import { IDLE_SNAPSHOT, useRideStore } from '../ride/rideStore'
import { demoRoutePoints } from '../route/demo'
import { buildRoute } from '../route/profile'
import { useRouteSelection } from '../route/selection'
import { DEFAULT_ENGINE_ID } from '../world/engines/registry'
import { isWebGlAvailable } from '../world/webgl'
import { createWorldCore, type WorldStatus } from '../world/worldCore'
import { HUD_BG, HUD_BG_ALPHA, HUD_MUTED, HUD_TEXT } from './hudTheme'
import WorldStage from './WorldStage'

const css = readFileSync('src/ui/WorldStage.css', 'utf8')

vi.mock('../world/webgl', () => ({ isWebGlAvailable: vi.fn<() => boolean>() }))
vi.mock('../world/worldCore', () => ({ createWorldCore: vi.fn<() => unknown>() }))

interface FakeView {
  onStats: (s: { fps: number; worstMs: number; engineId: string | null }) => void
  setRoute: ReturnType<typeof vi.fn>
  setEngine: ReturnType<typeof vi.fn>
  onEngine: (id: string | null, fellBack: boolean) => void
  engine: { id: string }
  dispose: ReturnType<typeof vi.fn>
  onStatus: (s: WorldStatus) => void
  container: HTMLElement
}
let views: FakeView[] = []
const route = buildRoute('a', demoRoutePoints())
const otherRoute = buildRoute('b', demoRoutePoints())

const flush = () => act(async () => {})
const select = (r: typeof route | null) => act(() => useRouteSelection.getState().select(r))
const live = () => views.filter((v) => v.dispose.mock.calls.length === 0).length
const kids = () => <p data-testid="kid">kid</p>

beforeEach(() => {
  views = []
  useSettingsStore.setState({ hydrated: true })
  vi.mocked(isWebGlAvailable).mockReturnValue(true)
  vi.mocked(createWorldCore).mockImplementation((opts) => {
    const v: FakeView = { onStats: (s) => opts.onStats?.(s), setRoute: vi.fn<() => void>(), setEngine: vi.fn<() => void>(), onEngine: (id, fb) => opts.onEngine?.(id, fb), engine: opts.engine, dispose: vi.fn<() => void>(), onStatus: (s) => opts.onStatus?.(s), container: opts.container }
    views.push(v)
    return v as never
  })
})
afterEach(() => {
  cleanup()
  resetSettingsStore()
  resetWorldEngineStore()
  useRouteSelection.getState().select(null)
  useRideStore.setState({ route: null, snapshot: IDLE_SNAPSHOT })
  vi.clearAllMocks()
})

describe('WorldStage CSS', () => {
  it('uses exactly the HUD constants', () => {
    const n = parseInt(HUD_BG.slice(1), 16)
    expect(css).toContain(`rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${HUD_BG_ALPHA})`)
    expect(css).toContain(HUD_TEXT)
    expect(css).toContain(HUD_MUTED)
    expect(css).toContain('rgba(11, 13, 16, 0.85)')
  })
})

describe('WorldStage', () => {
  it('without WebGL shows the notice, keeps the children and never creates a view', async () => {
    vi.mocked(isWebGlAvailable).mockReturnValue(false)
    render(<WorldStage>{kids()}</WorldStage>)
    await select(route)
    await flush()
    expect(screen.getByRole('status')).toHaveTextContent('3D view unavailable')
    expect(screen.getByTestId('kid')).toBeInTheDocument()
    expect(createWorldCore).not.toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: /3D view/ })).toBeNull()
  })

  it('puts the notice in flow before the children, inside the overlay', async () => {
    vi.mocked(isWebGlAvailable).mockReturnValue(false)
    const { container } = render(<WorldStage>{kids()}</WorldStage>)
    await flush()
    const overlay = container.querySelector('.world-overlay') as HTMLElement
    expect(overlay.firstElementChild).toHaveClass('world-notice')
    expect(overlay.firstElementChild?.nextElementSibling).toBe(screen.getByTestId('kid'))
    expect(css).not.toMatch(/\.world-notice\s*{[^}]*position:\s*absolute/)
  })

  it('without a route the stage is a plain background with the children and no canvas', async () => {
    const { container } = render(<WorldStage>{kids()}</WorldStage>)
    await flush()
    expect(screen.getByTestId('kid')).toBeInTheDocument()
    expect(container.querySelector('.world-stage')).not.toBeNull()
    expect(container.querySelector('.world-canvas')).toBeNull()
    expect(createWorldCore).not.toHaveBeenCalled()
  })

  it('creates one view with a container and the route, and disposes it on unmount', async () => {
    await select(route)
    const { unmount, container } = render(<WorldStage>{kids()}</WorldStage>)
    await flush()
    expect(createWorldCore).toHaveBeenCalledTimes(1)
    expect(views[0].container).toBeInstanceOf(HTMLElement)
    expect(views[0].container).toHaveAttribute('role', 'img')
    expect(views[0].container).toHaveAttribute('aria-label')
    expect(views[0].setRoute).toHaveBeenCalledWith(route)
    expect(container.querySelector('.world-canvas')).not.toBeNull()
    unmount()
    expect(views[0].dispose).toHaveBeenCalledTimes(1)
  })

  it('StrictMode: one live view while mounted, none after unmount', async () => {
    await select(route)
    const { unmount } = render(<StrictMode><WorldStage>{kids()}</WorldStage></StrictMode>)
    await flush()
    expect(live()).toBe(1)
    unmount()
    expect(live()).toBe(0)
    for (const v of views) expect(v.dispose).toHaveBeenCalledTimes(1)
  })

  it('unmounting before the import resolves creates nothing', async () => {
    await select(route)
    const { unmount } = render(<WorldStage>{kids()}</WorldStage>)
    unmount()
    await flush()
    expect(createWorldCore).not.toHaveBeenCalled()
  })

  it('a throwing createWorldCore falls back and the children stay', async () => {
    vi.mocked(createWorldCore).mockImplementation(() => {
      throw new Error('no context')
    })
    await select(route)
    const { container } = render(<WorldStage>{kids()}</WorldStage>)
    await flush()
    expect(screen.getByRole('status')).toHaveTextContent('3D view unavailable')
    expect(screen.getByTestId('kid')).toBeInTheDocument()
    expect(container.querySelector('.world-canvas')).toBeNull()
  })

  it('an error status disposes the view and falls back', async () => {
    await select(route)
    render(<WorldStage>{kids()}</WorldStage>)
    await flush()
    act(() => views[0].onStatus('error'))
    expect(views[0].dispose).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('status')).toHaveTextContent('3D view unavailable')
  })

  it('shows a banner while the context is lost', async () => {
    await select(route)
    render(<WorldStage>{kids()}</WorldStage>)
    await flush()
    act(() => views[0].onStatus('context-lost'))
    expect(screen.getByRole('status')).toHaveTextContent('3D view paused (graphics context lost)')
    act(() => views[0].onStatus('running'))
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('follows the show3d setting without remounting the children', async () => {
    await select(route)
    const { container } = render(<WorldStage>{kids()}</WorldStage>)
    await flush()
    const kid = screen.getByTestId('kid')
    act(() => useSettingsStore.setState({ show3d: false }))
    expect(views[0].dispose).toHaveBeenCalledTimes(1)
    expect(container.querySelector('.world-canvas')).toBeNull()
    expect(container.querySelector('.world-stage')).not.toBeNull()
    expect(screen.getByTestId('kid')).toBe(kid)
    act(() => useSettingsStore.setState({ show3d: true }))
    await flush()
    expect(createWorldCore).toHaveBeenCalledTimes(2)
    expect(live()).toBe(1)
    expect(screen.getByTestId('kid')).toBe(kid)
  })

  it('does not create a view while show3d is off', async () => {
    useSettingsStore.setState({ show3d: false })
    await select(route)
    render(<WorldStage>{kids()}</WorldStage>)
    await flush()
    expect(createWorldCore).not.toHaveBeenCalled()
  })

  it('waits for the saved settings: no core until hydrated, then one core with the saved engine and no switch', async () => {
    useSettingsStore.setState({ hydrated: false })
    await select(route)
    render(<WorldStage>{kids()}</WorldStage>)
    await flush()
    expect(createWorldCore).not.toHaveBeenCalled()
    act(() => useSettingsStore.setState({ hydrated: true, graphicsEngine: 'retro90s' }))
    await flush()
    expect(createWorldCore).toHaveBeenCalledTimes(1)
    expect(views[0].engine.id).toBe('retro90s')
    expect(views[0].setEngine).not.toHaveBeenCalled()
  })

  it('does not wait forever for storage: after 1.5 s it starts with the defaults, then switches without remounting', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      useSettingsStore.setState({ hydrated: false })
      await select(route)
      render(<WorldStage>{kids()}</WorldStage>)
      await act(async () => vi.advanceTimersByTime(1499))
      expect(createWorldCore).not.toHaveBeenCalled()
      await act(async () => vi.advanceTimersByTime(1))
      await flush()
      expect(createWorldCore).toHaveBeenCalledTimes(1)
      expect(views[0].engine.id).toBe(DEFAULT_ENGINE_ID)
      act(() => useSettingsStore.setState({ hydrated: true, graphicsEngine: 'retro90s' }))
      expect(createWorldCore).toHaveBeenCalledTimes(1)
      expect(views[0].setEngine).toHaveBeenCalledTimes(1)
      expect(views[0].setEngine).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'retro90s' }), undefined)
      expect(views[0].dispose).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })

  it('hydrating in time cancels the wait', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      useSettingsStore.setState({ hydrated: false })
      await select(route)
      render(<WorldStage>{kids()}</WorldStage>)
      act(() => useSettingsStore.setState({ hydrated: true, graphicsEngine: 'retro90s' }))
      await flush()
      await act(async () => vi.advanceTimersByTime(5000))
      expect(createWorldCore).toHaveBeenCalledTimes(1)
      expect(views[0].engine.id).toBe('retro90s')
      expect(views[0].setEngine).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })

  it('creates the core with the chosen engine', async () => {
    useSettingsStore.setState({ graphicsEngine: 'retro90s' })
    await select(route)
    render(<WorldStage>{kids()}</WorldStage>)
    await flush()
    expect(views[0].engine.id).toBe('retro90s')
  })

  it('an unknown saved engine id starts the default engine', async () => {
    useSettingsStore.setState({ graphicsEngine: 'gone-engine' })
    await select(route)
    render(<WorldStage>{kids()}</WorldStage>)
    await flush()
    expect(views[0].engine.id).toBe(DEFAULT_ENGINE_ID)
  })

  it('changing the setting calls setEngine on the same core and never recreates it', async () => {
    await select(route)
    render(<WorldStage>{kids()}</WorldStage>)
    await flush()
    act(() => useSettingsStore.setState({ graphicsEngine: 'gone-engine' }))
    act(() => useSettingsStore.setState({ graphicsEngine: 'retro90s' }))
    expect(createWorldCore).toHaveBeenCalledTimes(1)
    expect(views).toHaveLength(1)
    expect(views[0].setEngine).toHaveBeenCalledTimes(2)
    expect(views[0].setEngine).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'retro90s' }), undefined)
    expect(views[0].dispose).not.toHaveBeenCalled()
  })

  it('passes the remembered theme of the engine, and setEngine again when only the theme changes', async () => {
    useSettingsStore.setState({ graphicsEngine: 'retro90s', graphicsThemes: { retro90s: 'waterfront', modern: 'night' } })
    await select(route)
    render(<WorldStage>{kids()}</WorldStage>)
    await flush()
    expect((createWorldCore as unknown as { mock: { calls: [{ themeId?: string }][] } }).mock.calls[0][0].themeId).toBe('waterfront')
    act(() => useSettingsStore.setState({ graphicsThemes: { retro90s: 'other', modern: 'night' } }))
    expect(views[0].setEngine).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'retro90s' }), 'other')
    act(() => useSettingsStore.setState({ graphicsThemes: { retro90s: 'other', modern: 'day' } })) // another engine's theme: nothing to do
    expect(views[0].setEngine).toHaveBeenCalledTimes(1)
    expect(views).toHaveLength(1)
  })

  it('publishes the running engine and fallback flag, and clears them on unmount', async () => {
    await select(route)
    const { unmount } = render(<WorldStage>{kids()}</WorldStage>)
    await flush()
    act(() => views[0].onEngine('retro90s', true))
    expect(useWorldEngineStore.getState()).toMatchObject({ runningId: 'retro90s', fellBack: true, webgl: true })
    unmount()
    expect(useWorldEngineStore.getState()).toMatchObject({ runningId: null, fellBack: false })
  })

  it('copies frame stats into the store, drops them when the engine changes or the view goes', async () => {
    await select(route)
    const { unmount } = render(<WorldStage>{kids()}</WorldStage>)
    await flush()
    const shared = { fps: 60, worstMs: 17, engineId: 'modern' }
    act(() => views[0].onStats(shared))
    shared.fps = 1 // the core reuses its object: the store must hold a copy
    expect(useWorldEngineStore.getState().stats).toEqual({ fps: 60, worstMs: 17, engineId: 'modern' })
    act(() => views[0].onEngine('retro90s', false))
    expect(useWorldEngineStore.getState().stats).toBeNull()
    act(() => views[0].onStats({ fps: 30, worstMs: 40, engineId: 'retro90s' }))
    unmount()
    expect(useWorldEngineStore.getState().stats).toBeNull()
  })

  it('publishes that WebGL is unavailable', async () => {
    vi.mocked(isWebGlAvailable).mockReturnValue(false)
    render(<WorldStage>{kids()}</WorldStage>)
    await flush()
    expect(useWorldEngineStore.getState().webgl).toBe(false)
  })

  it('a new route reaches the existing view without creating another', async () => {
    await select(route)
    render(<WorldStage>{kids()}</WorldStage>)
    await flush()
    await select(otherRoute)
    expect(views).toHaveLength(1)
    expect(views[0].setRoute).toHaveBeenLastCalledWith(otherRoute)
  })

  it('does not remount the children when the stage appears, and keeps the controls outside', async () => {
    const { container } = render(
      <>
        <WorldStage>{kids()}</WorldStage>
        <button>Start</button>
      </>,
    )
    const before = screen.getByTestId('kid')
    await select(route)
    await flush()
    expect(screen.getByTestId('kid')).toBe(before)
    const stage = container.querySelector('.world-stage') as HTMLElement
    expect(stage.contains(before)).toBe(true)
    expect(stage.contains(screen.getByRole('button', { name: 'Start' }))).toBe(false)
  })
})
