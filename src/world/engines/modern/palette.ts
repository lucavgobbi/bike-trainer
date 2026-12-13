import { Color } from 'three'

/** Colours that belong to the engine itself (the rider); a theme brings its own world colours. */
export const MODERN_COLORS = {
  rider: 0xff5a4f,
  skin: 0xf0b995,
  helmet: 0xf4f6fa,
  bike: 0x2b2f3a,
} as const

/** sRGB hex → linear rgb, as three's ColorManagement does, for vertex colours. */
export function hexToLinearRgb(hex: number): [number, number, number] {
  const c = new Color().setHex(hex)
  return [c.r, c.g, c.b]
}
