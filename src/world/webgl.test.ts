import { afterEach, describe, expect, it, vi } from 'vitest'
import { isWebGlAvailable } from './webgl'

function canvasWith(getContext: (kind: string) => unknown): () => HTMLCanvasElement {
  return () => ({ getContext }) as unknown as HTMLCanvasElement
}

afterEach(() => vi.restoreAllMocks())

describe('isWebGlAvailable', () => {
  it('is true when a context exists', () => {
    expect(isWebGlAvailable(canvasWith(() => ({})))).toBe(true)
  })
  it('is false for null or a throw', () => {
    expect(isWebGlAvailable(canvasWith(() => null))).toBe(false)
    expect(isWebGlAvailable(canvasWith(() => { throw new Error('no') }))).toBe(false)
  })
  it('falls back to webgl 1', () => {
    expect(isWebGlAvailable(canvasWith((k) => (k === 'webgl2' ? null : {})))).toBe(true)
  })
  it('releases the probe context exactly once', () => {
    const loseContext = vi.fn<() => void>()
    expect(isWebGlAvailable(canvasWith(() => ({ getExtension: () => ({ loseContext }) })))).toBe(true)
    expect(loseContext).toHaveBeenCalledTimes(1)
  })
  it('is still true when releasing fails', () => {
    expect(isWebGlAvailable(canvasWith(() => ({ getExtension: () => null })))).toBe(true)
    expect(isWebGlAvailable(canvasWith(() => ({ getExtension: () => { throw new Error('x') } })))).toBe(true)
  })
  it('returns false when the default canvas has no WebGL', () => {
    const real = document.createElement.bind(document)
    vi.spyOn(document, 'createElement').mockImplementation((tag: string, o?: ElementCreationOptions) => {
      const el = real(tag, o)
      if (tag === 'canvas') (el as HTMLCanvasElement).getContext = (() => null) as HTMLCanvasElement['getContext']
      return el
    })
    expect(isWebGlAvailable()).toBe(false)
  })
})
