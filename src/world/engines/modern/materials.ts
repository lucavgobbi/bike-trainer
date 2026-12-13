import type { DataTexture, Material, ShaderMaterial } from 'three'
import { patchBobShader } from './bobShader'
import { patchFacadeShader } from './facadeShader'
import { createOutlineMaterial } from './outline'
import { MODERN_COLORS } from './palette'
import type { ModernTextures } from './textures'
import { createGradientMap, createToonMaterial } from './toon'
import { createWaterMaterial } from './water'

export const OUTLINE_COLOR = 0x1c2230
export const OUTLINE_THICKNESS_M = { building: 0.12, kerb: 0.03, rider: 0.015, riderThin: 0.006 }

/** One shared toon material per layer key (and the rider's), plus the gradient map they share. */
export class ModernMaterials {
  private readonly materials = new Map<string, Material>()
  private readonly gradientMap: DataTexture
  /** Its `uniforms.timeS.value` is written every frame. */
  water!: ShaderMaterial
  /** Shared with the boats' bob shader; written every frame. */
  readonly bobTime = { value: 0 }
  private disposed = false

  constructor(textures: ModernTextures) {
    const g = (this.gradientMap = createGradientMap())
    try {
      this.build(g, textures)
    } catch (err) {
      this.dispose() // a half-built set must not leak
      throw err
    }
  }

  private build(g: DataTexture, textures: ModernTextures): void {
    const add = (key: string, material: Material) => this.materials.set(key, material)
    add('road', createToonMaterial(g, { map: textures.asphalt }))
    add('ground', createToonMaterial(g, { map: textures.grass, polygonOffset: { factor: 1, units: 1 } }))
    add('promenade', createToonMaterial(g, { map: textures.paving, polygonOffset: { factor: 1, units: 1 } }))
    this.water = createWaterMaterial(MODERN_COLORS)
    add('water', this.water)
    // vertex colours are linear and multiply the map: the facade map is near-white
    const buildings = createToonMaterial(g, { map: textures.windows, vertexColors: true })
    buildings.onBeforeCompile = patchFacadeShader // interior-mapped windows; the facade atlas is its map
    buildings.customProgramCacheKey = () => 'modern-facade'
    add('buildings', buildings)
    add('markings', createToonMaterial(g, { color: MODERN_COLORS.markings, map: textures.paint, polygonOffset: { factor: -1, units: -1 } }))
    add('props', createToonMaterial(g, { vertexColors: true }))
    const boats = createToonMaterial(g, { vertexColors: true })
    boats.onBeforeCompile = patchBobShader(this.bobTime) // boats, buoys and gulls move in the vertex shader
    boats.customProgramCacheKey = () => 'modern-bob'
    add('boats', boats)
    add('vertex', createToonMaterial(g, { vertexColors: true }))
    add('skin', createToonMaterial(g, { color: MODERN_COLORS.skin }))
    add('helmet', createToonMaterial(g, { color: MODERN_COLORS.helmet }))
    add('outlineBuilding', createOutlineMaterial(OUTLINE_COLOR, OUTLINE_THICKNESS_M.building))
    add('outlineKerb', createOutlineMaterial(OUTLINE_COLOR, OUTLINE_THICKNESS_M.kerb))
    add('outlineRiderThin', createOutlineMaterial(OUTLINE_COLOR, OUTLINE_THICKNESS_M.riderThin))
    add('outlineRider', createOutlineMaterial(OUTLINE_COLOR, OUTLINE_THICKNESS_M.rider))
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
