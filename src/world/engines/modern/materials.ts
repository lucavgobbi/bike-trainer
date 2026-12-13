import type { DataTexture, Material } from 'three'
import { createOutlineMaterial, OUTLINE_COLOR } from './outline'
import { MODERN_COLORS } from './palette'
import type { ModernTheme, ThemeMaterials } from './theme'
import { defaultMakeCanvas, type MakeCanvas, type ModernTextures } from './textures'
import { createGradientMap, createToonMaterial } from './toon'

export const OUTLINE_THICKNESS_M = { rider: 0.015, riderThin: 0.006 }

/** The rider's shared toon materials plus the theme's own, behind one `get(key)`. They share one gradient map. */
export class ModernMaterials {
  private readonly materials = new Map<string, Material>()
  private readonly gradientMap: DataTexture
  private themed: ThemeMaterials | null = null
  private disposed = false

  constructor(textures: ModernTextures, theme: ModernTheme, canvas: { makeCanvas: MakeCanvas; anisotropy: number } = { makeCanvas: defaultMakeCanvas, anisotropy: 1 }) {
    const g = (this.gradientMap = createGradientMap())
    try {
      this.build(g, textures, theme, canvas)
    } catch (err) {
      this.dispose() // a half-built set must not leak
      throw err
    }
  }

  private build(g: DataTexture, textures: ModernTextures, theme: ModernTheme, canvas: { makeCanvas: MakeCanvas; anisotropy: number }): void {
    const add = (key: string, material: Material) => {
      if (this.materials.has(key)) {
        material.dispose()
        throw new Error(`Duplicate material key: ${key}`)
      }
      this.materials.set(key, material)
    }
    this.themed = theme.createMaterials({ gradientMap: g, textures, ...canvas })
    for (const [key, material] of Object.entries(this.themed.materials)) add(key, material)
    add('vertex', createToonMaterial(g, { vertexColors: true }))
    add('skin', createToonMaterial(g, { color: MODERN_COLORS.skin }))
    add('helmet', createToonMaterial(g, { color: MODERN_COLORS.helmet }))
    add('outlineRiderThin', createOutlineMaterial(OUTLINE_COLOR, OUTLINE_THICKNESS_M.riderThin))
    add('outlineRider', createOutlineMaterial(OUTLINE_COLOR, OUTLINE_THICKNESS_M.rider))
    add('bike', createToonMaterial(g, { color: MODERN_COLORS.bike }))
  }

  get(key: string): Material {
    const material = this.materials.get(key)
    if (!material) throw new Error(`Unknown material: ${key}`)
    return material
  }

  /** Once per frame: advances the theme's animated materials. Allocates nothing. */
  update(timeS: number): void {
    this.themed?.update(timeS)
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    for (const m of this.materials.values()) m.dispose()
    this.themed?.dispose?.()
    this.gradientMap.dispose()
  }
}
