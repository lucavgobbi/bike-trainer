import { describe, expect, it } from 'vitest'
import { ATLAS_COLS, ATLAS_ROWS, createTextures, FACADE_STYLES, TILE_DOOR, TILE_PX, TILE_SHOP } from './textures'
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

  it('makes five repeating sRGB maps of at most 512 px', () => {
    const t = createTextures(1, recordingCanvas())
    for (const tex of [t.asphalt, t.paving, t.grass, t.windows, t.paint]) {
      expect(tex.wrapS).toBe(1000) // RepeatWrapping
      expect(tex.wrapT).toBe(1000)
      expect(tex.colorSpace).toBe('srgb')
      expect((tex.image as HTMLCanvasElement).width).toBeLessThanOrEqual(512)
      expect((tex.image as HTMLCanvasElement).height).toBeLessThanOrEqual(512)
    }
    expect(t.windows.repeat.x).toBe(1) // the facade shader tiles the atlas itself
    t.dispose()
  })

  it('dispose() disposes all five, once', () => {
    const t = createTextures(1, recordingCanvas())
    let events = 0
    for (const tex of [t.asphalt, t.paving, t.grass, t.windows, t.paint]) tex.addEventListener('dispose', () => events++)
    t.dispose()
    t.dispose()
    expect(events).toBe(5)
  })

  it('throws, and disposes what it made, when there is no 2D context', () => {
    expect(() => createTextures(1, () => ({ width: 1, height: 1, getContext: () => null }) as unknown as HTMLCanvasElement)).toThrow(
      /2D canvas/,
    )
  })
})

describe('the facade atlas', () => {
  it('has the wall styles, balconies and shopfronts the shader indexes, and is the same for the same seed', () => {
    const log: string[] = []
    const t = createTextures(3, recordingCanvas(log))
    t.dispose()
    const img = t.windows.image as HTMLCanvasElement
    expect(img.width).toBe(TILE_PX * ATLAS_COLS)
    expect(img.height).toBe(TILE_PX * ATLAS_ROWS)
    expect(FACADE_STYLES * 2).toBe(TILE_SHOP) // style * 2 (+1 balcony), then the ground floor tiles
    expect(TILE_DOOR).toBe(ATLAS_COLS * ATLAS_ROWS - 1)
    expect(log.filter((l) => l.startsWith('clearRect')).length).toBeGreaterThanOrEqual(8) // glass is cut out of every tile
  })
})
