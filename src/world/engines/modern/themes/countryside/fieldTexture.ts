import type { CanvasTexture } from 'three'
import { mulberry32 } from '../../../../rng'
import { draw, type MakeCanvas } from '../../textures'

const SIZE = 512
const ROWS = 8 // a tile is 10 m: a row every 1.25 m

/**
 * Crop rows: pale and dark stripes along the road (v is the lateral axis) with a little speckle. Near-white overall, so
 * each field's vertex colour decides what it grows; the stripes make a plough field furrowed and a pasture mown.
 */
export function createFieldTexture(makeCanvas: MakeCanvas, anisotropy: number, seed = 20261215): CanvasTexture {
  const rand = mulberry32(seed)
  const texture = draw(makeCanvas, SIZE, SIZE, (ctx) => {
    const rowPx = SIZE / ROWS
    for (let r = 0; r < ROWS; r++) {
      const base = r % 2 ? 214 : 250
      ctx.fillStyle = `rgb(${base},${base},${base})`
      ctx.fillRect(0, r * rowPx, SIZE, rowPx)
      ctx.fillStyle = 'rgba(0,0,0,0.12)' // the furrow's shaded edge
      ctx.fillRect(0, r * rowPx + rowPx * 0.8, SIZE, rowPx * 0.2)
    }
    for (let i = 0; i < 1400; i++) {
      const v = 200 + Math.floor(rand() * 55)
      ctx.fillStyle = `rgba(${v},${v},${v},0.35)`
      ctx.fillRect(Math.floor(rand() * SIZE), Math.floor(rand() * SIZE), 2 + Math.floor(rand() * 5), 1 + Math.floor(rand() * 2))
    }
  })
  texture.anisotropy = anisotropy
  return texture
}
