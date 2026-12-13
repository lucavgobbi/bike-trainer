/** The 90s look is frozen: these colours are its own and do not follow the theme palette. */
export const RETRO_COLORS = {
  sky: 0x9fd0f0,
  road: 0x3a3f45,
  ground: 0x6f8f5e,
  water: 0x3d8fb5,
  markings: 0xf2f2f2,
}

/** sRGB → linear, as Three.js ColorManagement does, so vertex colours match material colours. */
export function hexToLinearRgb(hex: number): [number, number, number] {
  const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
  return [lin(((hex >> 16) & 255) / 255), lin(((hex >> 8) & 255) / 255), lin((hex & 255) / 255)]
}
