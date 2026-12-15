import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useIdleVisible } from './useIdleVisible'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

const fire = (type: string) => act(() => void window.dispatchEvent(new Event(type)))
const advance = (ms: number) => act(() => void vi.advanceTimersByTime(ms))

describe('useIdleVisible', () => {
  it('is visible at first and hides after the delay', () => {
    const { result } = renderHook(() => useIdleVisible({ hideAfterMs: 3000, forceVisible: false }))
    expect(result.current).toBe(true)
    advance(2999)
    expect(result.current).toBe(true)
    advance(1)
    expect(result.current).toBe(false)
  })

  it.each(['pointermove', 'pointerdown', 'touchstart', 'keydown'])('%s reveals it and restarts the delay', (type) => {
    const { result } = renderHook(() => useIdleVisible({ hideAfterMs: 3000, forceVisible: false }))
    advance(3000)
    expect(result.current).toBe(false)
    fire(type)
    expect(result.current).toBe(true)
    advance(2999)
    expect(result.current).toBe(true)
    advance(1)
    expect(result.current).toBe(false)
  })

  it('activity before the delay postpones hiding', () => {
    const { result } = renderHook(() => useIdleVisible({ hideAfterMs: 3000, forceVisible: false }))
    advance(2000)
    fire('pointermove')
    advance(2000)
    expect(result.current).toBe(true)
    advance(1000)
    expect(result.current).toBe(false)
  })

  it('never hides while forced, and counts the delay from when the force ends', () => {
    const { result, rerender } = renderHook((p: { force: boolean }) => useIdleVisible({ hideAfterMs: 3000, forceVisible: p.force }), {
      initialProps: { force: true },
    })
    advance(10000)
    expect(result.current).toBe(true)
    rerender({ force: false })
    expect(result.current).toBe(true)
    advance(2999)
    expect(result.current).toBe(true)
    advance(1)
    expect(result.current).toBe(false)
  })

  it('removes its listeners and timer on unmount', () => {
    const remove = vi.spyOn(window, 'removeEventListener')
    const { unmount } = renderHook(() => useIdleVisible({ hideAfterMs: 3000, forceVisible: false }))
    unmount()
    for (const type of ['pointermove', 'pointerdown', 'touchstart', 'keydown']) {
      expect(remove).toHaveBeenCalledWith(type, expect.any(Function))
    }
    expect(vi.getTimerCount()).toBe(0)
    remove.mockRestore()
  })
})
