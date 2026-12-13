import type { DataTexture, Material } from 'three'
import { MODERN_COLORS } from './palette'
import type { ModernTextures } from './textures'
import { createGradientMap, createToonMaterial } from './toon'

/** One shared toon material per layer key (and the rider's), plus the gradient map they share. */
export class ModernMaterials {
  private readonly materials = new Map<string, Material>()
  private readonly gradientMap: DataTexture
  private disposed = false

  constructor(textures: ModernTextures) {
    const g = (this.gradientMap = createGradientMap())
    const add = (key: string, material: Material) => this.materials.set(key, material)
    add('road', createToonMaterial(g, { map: textures.asphalt }))
    add('ground', createToonMaterial(g, { map: textures.grass, polygonOffset: { factor: 1, units: 1 } }))
    add('promenade', createToonMaterial(g, { map: textures.paving, polygonOffset: { factor: 1, units: 1 } }))
    add('water', createToonMaterial(g, { color: MODERN_COLORS.water }))
    // vertex colours are linear and multiply the map: the facade map is near-white
    add('buildings', createToonMaterial(g, { map: textures.windows, vertexColors: true }))
    add('markings', createToonMaterial(g, { color: MODERN_COLORS.markings, polygonOffset: { factor: -1, units: -1 } }))
    add('rider', createToonMaterial(g, { color: MODERN_COLORS.rider }))
    add('bike', createToonMaterial(g, { color: MODERN_COLORS.bike }))
  }

  get(key: string): Material {
    const material = this.materials.get(key)
    if (!material) throw new Error(`Unknown material: ${key}`)
    return material
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    for (const m of this.materials.values()) m.dispose()
    this.gradientMap.dispose()
  }
}
