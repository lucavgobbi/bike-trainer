import { Color } from 'three'

/** The Modern look is its own: bright, slightly saturated, and independent of the theme palette. */
export const MODERN_COLORS = {
  skyHorizon: 0xd6eeff,
  skyZenith: 0x4a98e6,
  water: 0x2aa6d8,
  markings: 0xffffff,
  rider: 0xff5a4f,
  skin: 0xf0b995,
  helmet: 0xf4f6fa,
  waterLight: 0x66ccf0,
  foam: 0xffffff,
  bike: 0x2b2f3a,
  buildings: [0xff9a76, 0xffd166, 0x5ed6e6, 0xc58be0, 0x8fd694, 0xf47fa6, 0xfff1dc, 0x7ea8f5],
} as const

/** sRGB hex → linear rgb, as three's ColorManagement does, for vertex colours. */
export function hexToLinearRgb(hex: number): [number, number, number] {
  const c = new Color().setHex(hex)
  return [c.r, c.g, c.b]
}
