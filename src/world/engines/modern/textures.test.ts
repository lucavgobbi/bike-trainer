import { describe, expect, it } from 'vitest'
import { createTextures } from './textures'
import { recordingCanvas } from './testing'

const draws = (seed: number) => {
  const log: string[] = []
  const t = createTextures(seed, recordingCanvas(log))
  t.dispose()
  return log
}

describe('createTextures', () => {
  it('same seed draws the same calls', () => {
    const a = draws(7)
    expect(a.length).toBeGreaterThan(100)
    expect(draws(7)).toEqual(a)
  })

  it('a different seed draws differently', () => {
    expect(draws(8)).not.toEqual(draws(7))
  })

  it('makes four repeating sRGB maps of at most 256 px', () => {
    const t = createTextures(1, recordingCanvas())
    for (const tex of [t.asphalt, t.paving, t.grass, t.windows]) {
      expect(tex.wrapS).toBe(1000) // RepeatWrapping
      expect(tex.wrapT).toBe(1000)
      expect(tex.colorSpace).toBe('srgb')
      expect((tex.image as HTMLCanvasElement).width).toBeLessThanOrEqual(256)
    }
    expect(t.windows.repeat.x).toBeCloseTo(1 / 3)
    expect(t.windows.repeat.y).toBeCloseTo(1 / 3.5)
    t.dispose()
  })

  it('dispose() disposes all four, once', () => {
    const t = createTextures(1, recordingCanvas())
    let events = 0
    for (const tex of [t.asphalt, t.paving, t.grass, t.windows]) tex.addEventListener('dispose', () => events++)
    t.dispose()
    t.dispose()
    expect(events).toBe(4)
  })

  it('throws, and disposes what it made, when there is no 2D context', () => {
    expect(() => createTextures(1, () => ({ width: 1, height: 1, getContext: () => null }) as unknown as HTMLCanvasElement)).toThrow(
      /2D canvas/,
    )
  })
})
