import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, sanitizeSettings } from './settings'

describe('sanitizeSettings', () => {
  it('returns defaults for empty or junk input', () => {
    expect(sanitizeSettings({})).toEqual(DEFAULT_SETTINGS)
    expect(sanitizeSettings(null)).toEqual(DEFAULT_SETTINGS)
  })
  it('fixes fields one by one', () => {
    expect(
      sanitizeSettings({ riderKg: 'x', bikeKg: 500, ftpW: NaN, unitSystem: 'furlongs', trainerDifficultyPct: 250 }),
    ).toEqual({ ...DEFAULT_SETTINGS, riderKg: 75, bikeKg: 30, ftpW: 200, unitSystem: 'metric', trainerDifficultyPct: 100 })
  })
  it('an old record without the HUD fields gets the defaults', () => {
    const s = sanitizeSettings({ riderKg: 80, ftpW: 250 })
    expect(s.hudLayout).toBe('split')
    expect(s.hudSize).toBe('md')
    expect(s.hudHidden).toEqual([])
    expect(s.show3d).toBe(true)
    expect(s.showByteInspector).toBe(false)
    expect(s.showFrameStats).toBe(false)
  })
  it('garbage HUD values fall back, dropping unknown and duplicate ids', () => {
    const s = sanitizeSettings({
      hudLayout: 'left',
      hudSize: 'xl',
      hudHidden: ['power', 'bogus', 'power'],
      show3d: 'yes',
      showByteInspector: 1,
      showFrameStats: null,
    })
    expect(s.hudLayout).toBe('split')
    expect(s.hudSize).toBe('md')
    expect(s.hudHidden).toEqual(['power'])
    expect(s.show3d).toBe(true)
    expect(s.showByteInspector).toBe(false)
    expect(s.showFrameStats).toBe(false)
  })
  it('valid HUD values round-trip', () => {
    const s = sanitizeSettings({ hudLayout: 'top', hudSize: 'lg', hudHidden: ['cadence', 'elevation'], show3d: false, showByteInspector: true, showFrameStats: true })
    expect(s).toMatchObject({ hudLayout: 'top', hudSize: 'lg', hudHidden: ['cadence', 'elevation'], show3d: false, showByteInspector: true, showFrameStats: true })
  })
  it.each([null, 'power', 5, { 0: 'power' }])('non-array hudHidden %j gives []', (v) => {
    expect(sanitizeSettings({ hudHidden: v }).hudHidden).toEqual([])
  })
  it('autoPauseRoute defaults to true and round-trips a boolean', () => {
    expect(DEFAULT_SETTINGS.autoPauseRoute).toBe(true)
    expect(sanitizeSettings({ autoPauseRoute: false }).autoPauseRoute).toBe(false)
    expect(sanitizeSettings({ autoPauseRoute: true }).autoPauseRoute).toBe(true)
  })
  it.each(['false', 0, null, {}])('garbage autoPauseRoute %j gives the default', (v) => {
    expect(sanitizeSettings({ autoPauseRoute: v }).autoPauseRoute).toBe(true)
  })
  it('graphicsEngine round-trips', () => {
    expect(sanitizeSettings({ graphicsEngine: 'retro90s' }).graphicsEngine).toBe('retro90s')
  })
  it('missing graphicsEngine gives the default', () => {
    expect(sanitizeSettings({ riderKg: 80 }).graphicsEngine).toBe(DEFAULT_SETTINGS.graphicsEngine)
  })
  it.each(['', 42, 'A B', 'x'.repeat(40), null])('garbage graphicsEngine %j gives the default', (v) => {
    expect(sanitizeSettings({ graphicsEngine: v }).graphicsEngine).toBe(DEFAULT_SETTINGS.graphicsEngine)
  })
  it('keeps an unknown but valid id', () => {
    expect(sanitizeSettings({ graphicsEngine: 'future-engine' }).graphicsEngine).toBe('future-engine')
  })
  describe('graphicsThemes', () => {
    const themes = (v: unknown) => sanitizeSettings({ graphicsThemes: v }).graphicsThemes
    it('defaults to empty', () => {
      expect(DEFAULT_SETTINGS.graphicsThemes).toEqual({})
      expect(themes(undefined)).toEqual({})
    })
    it('round-trips valid pairs, including unknown ids', () => {
      expect(themes({ modern: 'waterfront', 'future-engine': 'night-2' })).toEqual({ modern: 'waterfront', 'future-engine': 'night-2' })
      expect(sanitizeSettings(sanitizeSettings({ graphicsThemes: { modern: 'x' } })).graphicsThemes).toEqual({ modern: 'x' })
    })
    it.each([null, 42, 'modern', ['modern', 'x'], true])('garbage container %j gives {}', (v) => {
      expect(themes(v)).toEqual({})
    })
    it('drops invalid keys and values, keeps the rest', () => {
      expect(themes({ modern: 'ok', 'A B': 'x', retro90s: 'Bad Id', long: 'x'.repeat(40), ['y'.repeat(40)]: 'x', num: 5, empty: '' })).toEqual({ modern: 'ok' })
    })
    it('keeps at most 16 entries', () => {
      const many = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`e${i}`, 't']))
      expect(Object.keys(themes(many))).toHaveLength(16)
    })
  })
})
