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
    ).toEqual({ riderKg: 75, bikeKg: 30, ftpW: 200, unitSystem: 'metric', trainerDifficultyPct: 100 })
  })
})
