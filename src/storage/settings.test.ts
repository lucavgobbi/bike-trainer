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
    ).toEqual({ riderKg: 75, bikeKg: 30, ftpW: 200, unitSystem: 'metric', trainerDifficultyPct: 100, graphicsEngine: DEFAULT_SETTINGS.graphicsEngine })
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
})
