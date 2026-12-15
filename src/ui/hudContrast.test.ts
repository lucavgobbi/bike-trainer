import { describe, expect, it } from 'vitest'
import { RETRO_COLORS } from '../world/engines/retro90s/palette'
import { WATERFRONT_PALETTE } from '../world/engines/retro90s/themes/waterfront'
import { blendHex, contrastRatio } from './contrast'
import { HUD_BG, HUD_BG_ALPHA, HUD_MUTED, HUD_TEXT } from './hudTheme'
import type { IconAction } from './IconButton'
import { CANCEL_HOVER, ICON_COLORS, PANEL_BG } from './iconTheme'

const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`

describe('contrast helpers', () => {
  it('computes WCAG ratios', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 2)
    expect(contrastRatio('#767676', '#ffffff')).toBeCloseTo(4.54, 2)
    expect(contrastRatio('#123456', '#fedcba')).toBe(contrastRatio('#fedcba', '#123456'))
  })
  it('blends per channel with rounding', () => {
    expect(blendHex('#000000', '#ffffff', 0.5)).toBe('#808080')
    expect(blendHex('#0b0d10', '#ffffff', 0.85)).toBe('#303134')
  })
})

describe('icon button colours', () => {
  const actions = Object.keys(ICON_COLORS) as IconAction[]
  it('keeps the agreed colours', () => {
    expect(ICON_COLORS).toEqual({ add: '#3fb950', remove: '#f85149', close: '#9aa7b5', cancel: '#9aa7b5', upload: '#58a6ff' })
    expect(CANCEL_HOVER).toBe('#d29922')
    expect(PANEL_BG).toBe('#131820')
  })
  it.each(actions)('%s icon is at least 3:1 on the HUD and panel backgrounds', (action) => {
    expect(contrastRatio(ICON_COLORS[action], HUD_BG)).toBeGreaterThanOrEqual(3)
    expect(contrastRatio(ICON_COLORS[action], PANEL_BG)).toBeGreaterThanOrEqual(3)
  })
  it('cancel hover is at least 3:1 on the HUD and panel backgrounds', () => {
    expect(contrastRatio(CANCEL_HOVER, HUD_BG)).toBeGreaterThanOrEqual(3)
    expect(contrastRatio(CANCEL_HOVER, PANEL_BG)).toBeGreaterThanOrEqual(3)
  })
})

describe('HUD readability over the scene', () => {
  it('keeps the agreed colours', () => {
    expect(HUD_BG).toBe('#0b0d10')
    expect(HUD_BG_ALPHA).toBe(0.85)
    expect(HUD_TEXT).toBe('#e8ecf1')
    expect(HUD_MUTED).toBe('#9aa7b5')
  })

  const P = { ...RETRO_COLORS, buildings: WATERFRONT_PALETTE.buildings }
  const backgrounds: [string, string][] = [
    ['white', '#ffffff'],
    ['sky', hex(P.sky)],
    ['water', hex(P.water)],
    ['ground', hex(P.ground)],
    ['road', hex(P.road)],
    ...P.buildings.map((b): [string, string] => [`building ${hex(b)}`, hex(b)]),
  ]

  it.each(backgrounds)('text and muted text are at least 4.5:1 over %s', (_name, bg) => {
    const blended = blendHex(HUD_BG, bg, HUD_BG_ALPHA)
    expect(contrastRatio(HUD_TEXT, blended)).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio(HUD_MUTED, blended)).toBeGreaterThanOrEqual(4.5)
  })

  it('matches the recomputed reference values', () => {
    const over = (bg: string) => blendHex(HUD_BG, bg, HUD_BG_ALPHA)
    expect(over('#ffffff')).toBe('#303134')
    expect(contrastRatio(HUD_TEXT, over('#ffffff'))).toBeCloseTo(10.96, 2)
    expect(contrastRatio(HUD_MUTED, over('#ffffff'))).toBeCloseTo(5.31, 2)
    expect(over(hex(P.sky))).toBe('#212a32')
    expect(contrastRatio(HUD_TEXT, over(hex(P.sky)))).toBeCloseTo(12.28, 2)
    expect(contrastRatio(HUD_MUTED, over(hex(P.sky)))).toBeCloseTo(5.94, 2)
    expect(over(hex(P.water))).toBe('#132129')
    expect(contrastRatio(HUD_TEXT, over(hex(P.water)))).toBeCloseTo(13.86, 2)
    expect(contrastRatio(HUD_MUTED, over(hex(P.water)))).toBeCloseTo(6.71, 2)
    const lowest = Math.min(...P.buildings.map((b) => contrastRatio(HUD_MUTED, over(hex(b)))))
    expect(lowest).toBeCloseTo(5.79, 2)
  })
})

describe('options side rail tabs', () => {
  const RAIL_BG = '#0f141b'
  it('keeps muted text readable on the rail', () => {
    expect(contrastRatio('#9aa7b5', RAIL_BG)).toBeGreaterThanOrEqual(4.5)
  })
  it('keeps the selected text readable on the soft accent background', () => {
    expect(contrastRatio('#e8ecf1', blendHex('#3b82f6', RAIL_BG, 0.15))).toBeGreaterThanOrEqual(4.5)
  })
})
