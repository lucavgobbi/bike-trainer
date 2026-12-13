import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three'
import { mulberry32 } from '../../rng'

export type MakeCanvas = (widthPx: number, heightPx: number) => HTMLCanvasElement

export interface ModernTextures {
  asphalt: CanvasTexture
  paving: CanvasTexture
  grass: CanvasTexture
  /** The facade atlas: wall styles with window frames and balconies, and the shopfronts. Glass is transparent (alpha is the glass mask). */
  windows: CanvasTexture
  /** Slightly worn lane paint. */
  paint: CanvasTexture
  dispose(): void
}

/** Building facade repeat, in metres (box UVs are metres): one atlas tile covers one window cell. */
export const WINDOW_CELL_M = { u: 3, v: 3.5 }

/** Atlas layout: 4 x 2 tiles of TILE_PX. Tile = style * 2 (+1 with a balcony) for the three wall styles, then the ground floor ones. */
export const ATLAS_COLS = 4
export const ATLAS_ROWS = 2
export const TILE_PX = 128
export const FACADE_STYLES = 3
export const TILE_SHOP = 6
export const TILE_DOOR = 7
/** A UV (in metres) that samples plain wall: a negative height means "no windows here" (roofs, foundations). */
export const BLANK_FACADE_UV: [number, number] = [0.2, -1]

export const defaultMakeCanvas: MakeCanvas = (w, h) => {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  return canvas
}

type Ctx = CanvasRenderingContext2D
type Rand = () => number

export function draw(makeCanvas: MakeCanvas, width: number, height: number, paint: (ctx: Ctx) => void): CanvasTexture {
  const canvas = makeCanvas(width, height)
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
const int = (n: number) => Math.floor(n)

/** A rect that wraps around the edges of a repeating `size` px texture, so the tile has no seam. */
function wrapRect(ctx: Ctx, size: number, x: number, y: number, w: number, h: number) {
  const xs = x + w > size ? [0, -size] : [0]
  const ys = y + h > size ? [0, -size] : [0]
  for (const dx of xs) for (const dy of ys) ctx.fillRect(x + dx, y + dy, w, h)
}

function speckle(ctx: Ctx, rand: Rand, size: number, count: number, shade: (r: number) => string, maxPx: number) {
  for (let i = 0; i < count; i++) {
    ctx.fillStyle = shade(rand())
    wrapRect(ctx, size, int(rand() * size), int(rand() * size), 1 + int(rand() * maxPx), 1 + int(rand() * maxPx))
  }
}

function paintAsphalt(ctx: Ctx, rand: Rand, S: number) {
  ctx.fillStyle = grey(80)
  ctx.fillRect(0, 0, S, S)
  for (let i = 0; i < 50; i++) { // large soft tonal drift
    ctx.fillStyle = rand() < 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.05)'
    wrapRect(ctx, S, int(rand() * S), int(rand() * S), 40 + int(rand() * 90), 30 + int(rand() * 80))
  }
  for (let i = 0; i < 3; i++) { // repair patches: a slightly different tone with a dark seam
    const w = 70 + int(rand() * 80)
    const h = 40 + int(rand() * 50)
    const x = int(rand() * (S - w))
    const y = int(rand() * (S - h))
    ctx.fillStyle = grey(68 + int(rand() * 8))
    ctx.fillRect(x, y, w, h)
    ctx.fillStyle = 'rgba(25,25,28,0.55)'
    ctx.fillRect(x, y, w, 2)
    ctx.fillRect(x, y + h - 2, w, 2)
    ctx.fillRect(x, y, 2, h)
    ctx.fillRect(x + w - 2, y, 2, h)
  }
  speckle(ctx, rand, S, 16000, (r) => grey(56 + int(r * 56)), 2) // grain
  for (let c = 0; c < 6; c++) { // cracks: a wandering line with the odd branch
    let x = rand() * S
    let y = rand() * S
    let a = rand() * Math.PI * 2
    const steps = 50 + int(rand() * 60)
    ctx.fillStyle = 'rgb(34,34,38)'
    for (let i = 0; i < steps; i++) {
      a += (rand() - 0.5) * 0.7
      x = (x + Math.cos(a) * 2 + S) % S
      y = (y + Math.sin(a) * 2 + S) % S
      wrapRect(ctx, S, int(x), int(y), 2, 1 + int(rand() * 2))
      if (rand() < 0.05) wrapRect(ctx, S, int(x + Math.cos(a + 1) * 3), int(y + Math.sin(a + 1) * 3), 1, 3)
    }
  }
}

function paintPaving(ctx: Ctx, rand: Rand, S: number) {
  const rowH = 32
  const tileW = 64
  ctx.fillStyle = 'rgb(168,152,132)' // grout
  ctx.fillRect(0, 0, S, S)
  for (let r = 0; r < S / rowH; r++) {
    for (let k = 0; k < S / tileW; k++) {
      const x = k * tileW + (r % 2) * (tileW / 2)
      const warm = int(rand() * 20)
      const dark = rand() < 0.12 ? 22 : 0
      ctx.fillStyle = `rgb(${222 - warm - dark},${204 - warm - dark},${176 - warm * 1.3 - dark})`
      wrapRect(ctx, S, x + 1, r * rowH + 1, tileW - 2, rowH - 2)
      ctx.fillStyle = 'rgba(255,255,255,0.22)' // lit top-left edge
      wrapRect(ctx, S, x + 1, r * rowH + 1, tileW - 2, 1)
      ctx.fillStyle = 'rgba(80,60,40,0.12)'
      wrapRect(ctx, S, x + 1, r * rowH + rowH - 2, tileW - 2, 1)
    }
  }
  speckle(ctx, rand, S, 2500, (r) => (r < 0.5 ? 'rgba(90,70,50,0.18)' : 'rgba(255,255,255,0.16)'), 2)
}

function paintGrass(ctx: Ctx, rand: Rand, S: number) {
  ctx.fillStyle = 'rgb(108,184,96)'
  ctx.fillRect(0, 0, S, S)
  for (let i = 0; i < 70; i++) { // tonal variation: big translucent patches, lighter and darker
    ctx.fillStyle = rand() < 0.5 ? 'rgba(160,226,110,0.13)' : 'rgba(60,128,76,0.13)'
    wrapRect(ctx, S, int(rand() * S), int(rand() * S), 50 + int(rand() * 130), 40 + int(rand() * 110))
  }
  speckle(ctx, rand, S, 1800, (r) => `rgb(${86 + int(r * 30)},${160 + int(r * 40)},${76 + int(r * 20)})`, 2)
  for (let i = 0; i < 2600; i++) { // blades
    ctx.fillStyle = rand() < 0.5 ? 'rgb(138,208,104)' : 'rgb(76,150,82)'
    wrapRect(ctx, S, int(rand() * S), int(rand() * S), 1, 3 + int(rand() * 4))
  }
  const flowers = ['rgb(255,255,255)', 'rgb(255,226,96)', 'rgb(255,170,200)']
  for (let i = 0; i < 28; i++) {
    ctx.fillStyle = flowers[int(rand() * flowers.length)]
    wrapRect(ctx, S, int(rand() * S), int(rand() * S), 2, 2)
  }
}

function paintPaint(ctx: Ctx, rand: Rand, S: number) {
  ctx.fillStyle = 'rgb(252,252,249)'
  ctx.fillRect(0, 0, S, S)
  for (let i = 0; i < 40; i++) { // dirt and tyre grime
    ctx.fillStyle = 'rgba(70,64,56,0.07)'
    wrapRect(ctx, S, int(rand() * S), int(rand() * S), 20 + int(rand() * 60), 4 + int(rand() * 20))
  }
  speckle(ctx, rand, S, 700, (r) => grey(150 + int(r * 70)), 4) // chips
  speckle(ctx, rand, S, 160, (r) => grey(86 + int(r * 40)), 3) // bare asphalt showing through
  for (let i = 0; i < 40; i++) { // scuffs along the dash
    ctx.fillStyle = grey(222 + int(rand() * 18))
    wrapRect(ctx, S, int(rand() * S), int(rand() * S), 10 + int(rand() * 40), 1 + int(rand() * 2))
  }
}

// ---------------------------------------------------------------- facade atlas

const INK = 'rgb(70,76,92)'
const GLASS = 'rgba(150,190,225,0.2)' // alpha is the glass mask: the building shader draws the room behind it

function glass(ctx: Ctx, x: number, y: number, w: number, h: number) {
  ctx.fillStyle = INK
  ctx.fillRect(x - 5, y - 5, w + 10, h + 10)
  ctx.fillStyle = 'rgb(255,255,255)'
  ctx.fillRect(x - 3, y - 3, w + 6, h + 6)
  ctx.clearRect(x, y, w, h)
  ctx.fillStyle = GLASS
  ctx.fillRect(x, y, w, h)
}

function mullion(ctx: Ctx, x: number, y: number, w: number, h: number) {
  ctx.fillStyle = INK
  ctx.fillRect(x - 2, y, w + 4, h)
  ctx.fillStyle = 'rgb(255,255,255)'
  ctx.fillRect(x - 1, y, w + 2, h)
}

function sill(ctx: Ctx, x: number, y: number, w: number) {
  ctx.fillStyle = INK
  ctx.fillRect(x - 8, y + 5, w + 16, 5)
  ctx.fillStyle = 'rgb(236,236,240)'
  ctx.fillRect(x - 7, y + 5, w + 14, 3)
}

function wall(ctx: Ctx, rand: Rand, style: number) {
  const T = TILE_PX
  if (style === 0) { // brick, running bond
    ctx.fillStyle = 'rgb(206,198,190)'
    ctx.fillRect(0, 0, T, T)
    for (let r = 0; r < T / 8; r++) {
      for (let x = -9; x < T; x += 18) {
        const tint = int(rand() * 16)
        ctx.fillStyle = `rgb(${246 - tint},${238 - tint * 1.1},${230 - tint * 1.2})`
        ctx.fillRect(x + (r % 2) * 9 + 1, r * 8 + 1, 16, 6)
      }
    }
  } else if (style === 1) { // smooth plaster with a cornice and a faint stain
    ctx.fillStyle = 'rgb(247,244,239)'
    ctx.fillRect(0, 0, T, T)
    speckle(ctx, rand, T, 160, (r) => `rgba(120,110,100,${0.05 + r * 0.05})`, 2)
    ctx.fillStyle = 'rgb(255,255,255)'
    ctx.fillRect(0, 0, T, 5)
    ctx.fillStyle = 'rgb(214,210,206)'
    ctx.fillRect(0, 5, T, 2)
    ctx.fillStyle = 'rgba(120,110,100,0.07)'
    ctx.fillRect(int(rand() * 60), 100, 30 + int(rand() * 40), 28)
  } else { // cladding panels
    ctx.fillStyle = 'rgb(200,204,212)'
    ctx.fillRect(0, 0, T, T)
    for (let y = 0; y < 2; y++) {
      for (let x = 0; x < 4; x++) {
        const tint = int(rand() * 10)
        ctx.fillStyle = `rgb(${242 - tint},${244 - tint},${248 - tint})`
        ctx.fillRect(x * 32 + 1, y * 64 + 1, 30, 62)
      }
    }
  }
}

function windows(ctx: Ctx, style: number) {
  if (style === 0) {
    glass(ctx, 34, 33, 60, 62)
    mullion(ctx, 63, 33, 2, 62)
    mullion(ctx, 34, 62, 60, 2)
    sill(ctx, 34, 95, 60)
  } else if (style === 1) {
    glass(ctx, 24, 38, 80, 57)
    mullion(ctx, 63, 38, 2, 57)
    sill(ctx, 24, 95, 80)
  } else {
    glass(ctx, 26, 28, 32, 67)
    glass(ctx, 70, 28, 32, 67)
    sill(ctx, 26, 95, 76)
  }
}

function balcony(ctx: Ctx) {
  ctx.fillStyle = INK
  ctx.fillRect(12, 94, 104, 8)
  ctx.fillStyle = 'rgb(226,226,232)'
  ctx.fillRect(13, 94, 102, 5)
  ctx.fillStyle = INK
  for (let x = 16; x <= 110; x += 7) ctx.fillRect(x, 77, 2, 17)
  ctx.fillRect(14, 74, 100, 4)
  ctx.fillStyle = 'rgb(255,255,255)'
  ctx.fillRect(14, 74, 100, 2)
}

function shopfront(ctx: Ctx, rand: Rand, door: boolean) {
  const T = TILE_PX
  ctx.fillStyle = 'rgb(240,236,230)'
  ctx.fillRect(0, 0, T, T)
  ctx.fillStyle = 'rgb(214,218,228)' // sign band
  ctx.fillRect(4, 5, T - 8, 21)
  ctx.fillStyle = 'rgb(255,255,255)'
  for (let x = 12; x < T - 20; x += 12) ctx.fillRect(x, 10 + int(rand() * 3), 7 + int(rand() * 3), 9)
  for (let i = 0; i < 10; i++) { // awning stripes
    ctx.fillStyle = i % 2 ? 'rgb(255,255,255)' : 'rgb(196,204,222)'
    ctx.fillRect(i * 12.8, 30, 12.8, 18)
    ctx.fillRect(i * 12.8 + 1, 48, 10.8, 3)
  }
  ctx.fillStyle = INK
  ctx.fillRect(0, 29, T, 1)
  ctx.fillStyle = 'rgb(200,200,206)' // bulkhead
  ctx.fillRect(0, 112, T, 16)
  if (door) {
    glass(ctx, 12, 58, 50, 54)
    mullion(ctx, 36, 58, 2, 54)
    ctx.fillStyle = INK
    ctx.fillRect(72, 55, 44, 73)
    ctx.fillStyle = 'rgb(232,236,244)'
    ctx.fillRect(74, 57, 40, 71)
    ctx.fillStyle = 'rgb(206,212,226)'
    ctx.fillRect(79, 63, 30, 24)
    ctx.fillRect(79, 92, 30, 28)
    ctx.fillStyle = INK
    ctx.fillRect(106, 90, 4, 4)
  } else {
    glass(ctx, 12, 58, 104, 54)
    mullion(ctx, 45, 58, 2, 54)
    mullion(ctx, 81, 58, 2, 54)
  }
}

function paintAtlas(ctx: Ctx, rand: Rand) {
  for (let tile = 0; tile < ATLAS_COLS * ATLAS_ROWS; tile++) {
    ctx.save()
    ctx.translate((tile % ATLAS_COLS) * TILE_PX, int(tile / ATLAS_COLS) * TILE_PX)
    ctx.beginPath()
    ctx.rect(0, 0, TILE_PX, TILE_PX)
    ctx.clip()
    if (tile >= TILE_SHOP) {
      shopfront(ctx, rand, tile === TILE_DOOR)
    } else {
      const style = tile >> 1
      wall(ctx, rand, style)
      windows(ctx, style)
      if (tile & 1) balcony(ctx)
    }
    ctx.restore()
  }
}

/** Five procedural maps, all drawn from one seeded stream so the same seed draws the same pixels. */
export function createTextures(seed: number, makeCanvas: MakeCanvas, anisotropy = 1): ModernTextures {
  const rand = mulberry32(seed)
  const made: CanvasTexture[] = []
  const track = (t: CanvasTexture) => (made.push(t), t)
  try {
    const asphalt = track(draw(makeCanvas, 512, 512, (ctx) => paintAsphalt(ctx, rand, 512)))
    const paving = track(draw(makeCanvas, 512, 512, (ctx) => paintPaving(ctx, rand, 512)))
    const grass = track(draw(makeCanvas, 512, 512, (ctx) => paintGrass(ctx, rand, 512)))
    const facades = track(draw(makeCanvas, TILE_PX * ATLAS_COLS, TILE_PX * ATLAS_ROWS, (ctx) => paintAtlas(ctx, rand)))
    const paint = track(draw(makeCanvas, 256, 256, (ctx) => paintPaint(ctx, rand, 256)))
    paint.repeat.set(1, 5) // a dash is 0.2 m wide: sample a narrow band so chips read as streaks along it
    for (const t of made) t.anisotropy = anisotropy // the road, ground and facades are seen at a grazing angle
    let disposed = false
    return {
      asphalt, paving, grass, windows: facades, paint,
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
