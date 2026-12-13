import { describe, expect, it } from 'vitest'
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
})
