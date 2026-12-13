import { Material, Texture, type ShaderMaterial } from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ModernMaterials } from './materials'
import { waterfront } from './themes/waterfront'
import { createTextures } from './textures'
import { recordingCanvas } from './testing'

afterEach(() => vi.restoreAllMocks())

describe('ModernMaterials', () => {
  it('disposes what it had built, and the gradient map, when construction throws halfway', () => {
    const real = createTextures(1, recordingCanvas())
    const textures = new Proxy(real, {
      get(target, prop) {
        if (prop === 'windows') throw new Error('boom') // after road, ground, promenade and water exist
        return Reflect.get(target, prop)
      },
    })
    const materialDispose = vi.spyOn(Material.prototype, 'dispose')
    const textureDispose = vi.spyOn(Texture.prototype, 'dispose')
    expect(() => new ModernMaterials(textures, waterfront)).toThrow('boom')
    expect(materialDispose).toHaveBeenCalledTimes(4)
    expect(textureDispose).toHaveBeenCalledTimes(1) // the gradient map; the textures belong to the caller
    real.dispose()
  })

  it('throws on a material key the theme shares with the engine, disposing what it had made', () => {
    const textures = createTextures(1, recordingCanvas())
    const clash = { ...waterfront, createMaterials: (ctx: Parameters<typeof waterfront.createMaterials>[0]) => {
      const made = waterfront.createMaterials(ctx)
      return { ...made, materials: { ...made.materials, skin: made.materials.road } }
    } }
    const materialDispose = vi.spyOn(Material.prototype, 'dispose')
    expect(() => new ModernMaterials(textures, clash)).toThrow('Duplicate material key: skin')
    expect(materialDispose).toHaveBeenCalled()
    textures.dispose()
  })

  it('exposes the water material and disposes everything once', () => {
    const textures = createTextures(1, recordingCanvas())
    const m = new ModernMaterials(textures, waterfront)
    const water = m.get('water') as ShaderMaterial
    expect(water.uniforms.timeS.value).toBe(0)
    const spy = vi.spyOn(water, 'dispose')
    m.dispose()
    m.dispose()
    expect(spy).toHaveBeenCalledTimes(1)
    textures.dispose()
  })
})
