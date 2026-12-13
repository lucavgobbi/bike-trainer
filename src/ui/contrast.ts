function channels(hex: string): [number, number, number] {
  const n = parseInt(hex.replace('#', ''), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

/** WCAG 2.x relative luminance of an sRGB colour. */
function luminance(hex: string): number {
  const [r, g, b] = channels(hex).map((c) => {
    const v = c / 255
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** WCAG contrast ratio, (L1 + 0.05) / (L2 + 0.05) with L1 the lighter colour. */
export function contrastRatio(fgHex: string, bgHex: string): number {
  const a = luminance(fgHex)
  const b = luminance(bgHex)
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

/** The colour of fg drawn at fgAlpha over bg: per channel round(fg·a + bg·(1−a)), as '#rrggbb'. */
export function blendHex(fgHex: string, bgHex: string, fgAlpha: number): string {
  const fg = channels(fgHex)
  const bg = channels(bgHex)
  const out = fg.map((c, i) => Math.round(c * fgAlpha + bg[i] * (1 - fgAlpha)))
  return `#${out.map((c) => c.toString(16).padStart(2, '0')).join('')}`
}
