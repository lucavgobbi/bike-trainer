import { describe, expect, it } from 'vitest'
import { resolveThemeId } from '../engine'
import { MODERN_THEMES } from './modern/themes'
import { RETRO_THEMES } from './retro90s/themes'
import { DEFAULT_ENGINE_ID, ENGINES, resolveEngine } from './registry'

describe('registry', () => {
  it('resolves an unknown id to the default engine', () => {
    expect(resolveEngine('nope').id).toBe(DEFAULT_ENGINE_ID)
    expect(resolveEngine('').id).toBe(DEFAULT_ENGINE_ID)
  })
  it('defaults to modern', () => {
    expect(DEFAULT_ENGINE_ID).toBe('modern')
    expect(ENGINES.map((e) => e.id)).toEqual(['modern', 'retro90s'])
  })
  it('resolves a known id to itself', () => {
    for (const e of ENGINES) expect(resolveEngine(e.id)).toBe(e)
  })
  it('has unique ids, names and descriptions', () => {
    for (const key of ['id', 'name', 'description'] as const) {
      const values = ENGINES.map((e) => e[key])
      expect(values.every((v) => v.length > 0)).toBe(true)
      expect(new Set(values).size).toBe(values.length)
    }
  })
  it('has ids the settings sanitiser accepts', () => {
    for (const e of ENGINES) expect(e.id).toMatch(/^[a-z0-9-]+$/)
  })
  it('lists themes for every engine: unique valid ids, a default that exists', () => {
    for (const e of ENGINES) {
      expect(e.themes.length).toBeGreaterThan(0)
      const ids = e.themes.map((t) => t.id)
      expect(new Set(ids).size).toBe(ids.length)
      for (const t of e.themes) {
        expect(t.id).toMatch(/^[a-z0-9-]+$/)
        expect(t.id.length).toBeLessThanOrEqual(32)
        expect(t.name.length).toBeGreaterThan(0)
        expect(t.description.length).toBeGreaterThan(0)
      }
      expect(ids).toContain(e.defaultThemeId)
    }
  })
  it('retro90s offers waterfront only', () => {
    expect(resolveEngine('retro90s').themes.map((t) => t.id)).toEqual(['waterfront'])
  })
  it('resolves an unknown or missing theme to the engine default', () => {
    const e = resolveEngine('modern')
    expect(resolveThemeId(e, 'nope')).toBe(e.defaultThemeId)
    expect(resolveThemeId(e, undefined)).toBe(e.defaultThemeId)
    expect(resolveThemeId(e, e.themes[0].id)).toBe(e.themes[0].id)
  })
  it("lists exactly the themes each engine's code provides", () => {
    for (const [id, themes] of [['modern', MODERN_THEMES], ['retro90s', RETRO_THEMES]] as const) {
      const e = resolveEngine(id)
      expect(e.themes.map((t) => t.id).toSorted()).toEqual(Object.keys(themes).toSorted())
      for (const t of e.themes) expect(themes[t.id].id).toBe(t.id)
    }
  })
})
