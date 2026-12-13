import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three'
import { mulberry32 } from '../../rng'

export type MakeCanvas = (widthPx: number, heightPx: number) => HTMLCanvasElement

export interface ModernTextures {
  asphalt: CanvasTexture
  paving: CanvasTexture
  grass: CanvasTexture
  windows: CanvasTexture
  dispose(): void
}

/** Building facade repeat, in metres (box UVs are metres). */
export const WINDOW_CELL_M = { u: 3, v: 3.5 }

/** The facade map: a pale wall with one window; everything outside the rectangle is blank wall. */
export const FACADE_PX = 64
export const WINDOW_RECT_PX = { x: 14, y: 10, w: 36, h: 34 }
/** A UV (in metres, before the repeat) that samples blank wall: roofs use it so they get no windows. */
export const BLANK_FACADE_UV: [number, number] = [0.07 * WINDOW_CELL_M.u, 0.1 * WINDOW_CELL_M.v]

export const defaultMakeCanvas: MakeCanvas = (w, h) => {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  return canvas
}

type Ctx = CanvasRenderingContext2D

function draw(makeCanvas: MakeCanvas, size: number, paint: (ctx: Ctx) => void): CanvasTexture {
  const canvas = makeCanvas(size, size)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('2D canvas unavailable')
  paint(ctx)
  const texture = new CanvasTexture(canvas)
  texture.wrapS = RepeatWrapping
  texture.wrapT = RepeatWrapping
  texture.colorSpace = SRGBColorSpace
  return texture
}

const grey = (v: number) => `rgb(${v},${v},${v})`

function speckle(ctx: Ctx, rand: () => number, size: number, count: number, shade: (r: number) => string, maxPx: number) {
  for (let i = 0; i < count; i++) {
    ctx.fillStyle = shade(rand())
    ctx.fillRect(Math.floor(rand() * size), Math.floor(rand() * size), 1 + Math.floor(rand() * maxPx), 1 + Math.floor(rand() * maxPx))
  }
}

/** Four small procedural maps, all drawn from one seeded stream so the same seed draws the same pixels. */
export function createTextures(seed: number, makeCanvas: MakeCanvas = defaultMakeCanvas, anisotropy = 1): ModernTextures {
  const rand = mulberry32(seed)
  const made: CanvasTexture[] = []
  const track = (t: CanvasTexture) => (made.push(t), t)
  try {
    const asphalt = track(
      draw(makeCanvas, 128, (ctx) => {
        ctx.fillStyle = grey(78)
        ctx.fillRect(0, 0, 128, 128)
        speckle(ctx, rand, 128, 500, (r) => grey(62 + Math.floor(r * 40)), 2)
      }),
    )
    const paving = track(
      draw(makeCanvas, 128, (ctx) => {
        ctx.fillStyle = 'rgb(214,196,170)'
        ctx.fillRect(0, 0, 128, 128)
        for (let y = 0; y < 4; y++) {
          for (let x = 0; x < 4; x++) {
            const tint = Math.floor(rand() * 18)
            ctx.fillStyle = `rgb(${220 - tint},${202 - tint},${176 - tint})`
            ctx.fillRect(x * 32 + 1, y * 32 + 1, 30, 30)
          }
        }
      }),
    )
    const grass = track(
      draw(makeCanvas, 128, (ctx) => {
        ctx.fillStyle = 'rgb(108,184,96)'
        ctx.fillRect(0, 0, 128, 128)
        speckle(ctx, rand, 128, 600, (r) => `rgb(${86 + Math.floor(r * 30)},${160 + Math.floor(r * 40)},${76 + Math.floor(r * 20)})`, 2)
      }),
    )
    const windows = track(
      draw(makeCanvas, FACADE_PX, (ctx) => {
        ctx.fillStyle = 'rgb(246,244,240)' // wall, tinted by the vertex colour
        ctx.fillRect(0, 0, FACADE_PX, FACADE_PX)
        const lit = rand() // one of two window glass tones per seed, kept deterministic
        ctx.fillStyle = lit > 0.5 ? 'rgb(120,160,205)' : 'rgb(104,146,196)'
        const r = WINDOW_RECT_PX
        ctx.fillRect(r.x, r.y, r.w, r.h)
        ctx.fillStyle = 'rgb(214,226,240)'
        ctx.fillRect(r.x, r.y, r.w, 6)
      }),
    )
    for (const t of [asphalt, paving, grass]) t.anisotropy = anisotropy // the road and ground are seen at a grazing angle
    windows.repeat.set(1 / WINDOW_CELL_M.u, 1 / WINDOW_CELL_M.v)
    let disposed = false
    return {
      asphalt, paving, grass, windows,
      dispose() {
        if (disposed) return
        disposed = true
        for (const t of made) t.dispose()
      },
    }
  } catch (err) {
    for (const t of made) t.dispose()
    throw err
  }
}
