import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { resetWorldEngineStore, useWorldEngineStore } from '../state/worldEngineStore'
import FrameStatsPanel from './FrameStatsPanel'

afterEach(() => {
  cleanup()
  resetWorldEngineStore()
})

describe('FrameStatsPanel', () => {
  it('renders nothing when there are no stats', () => {
    const { container } = render(<FrameStatsPanel />)
    expect(container).toBeEmptyDOMElement()
  })

  it('shows the engine name, fps and worst frame', () => {
    useWorldEngineStore.setState({ stats: { fps: 59.8, worstMs: 23.4, engineId: 'retro90s' } })
    render(<FrameStatsPanel />)
    expect(screen.getByText('Graphics: 90s games · 60 fps · worst 23 ms (last 3 s)')).toBeInTheDocument()
  })

  it('follows the store and disappears again', () => {
    render(<FrameStatsPanel />)
    act(() => useWorldEngineStore.setState({ stats: { fps: 120, worstMs: 9, engineId: 'modern' } }))
    expect(screen.getByText(/Graphics: Modern · 120 fps · worst 9 ms/)).toBeInTheDocument()
    act(() => useWorldEngineStore.setState({ stats: null }))
    expect(screen.queryByText(/Graphics:/)).toBeNull()
  })
})
