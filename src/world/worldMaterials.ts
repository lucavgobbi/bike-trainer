import { MeshLambertMaterial, type Material } from 'three'
import type { Theme } from './theme'

/** One shared material per theme layer; the owner disposes them once. */
export class WorldMaterials {
  private readonly materials = new Map<string, MeshLambertMaterial>()
  private disposed = false

  constructor(theme: Theme) {
    for (const [key, spec] of Object.entries(theme.materials)) {
      const material = new MeshLambertMaterial({ color: spec.color, vertexColors: spec.vertexColors ?? false })
      const offset = spec.polygonOffset
      if (offset && (offset.factor !== 0 || offset.units !== 0)) {
        material.polygonOffset = true
        material.polygonOffsetFactor = offset.factor
        material.polygonOffsetUnits = offset.units
      }
      this.materials.set(key, material)
    }
  }

  get(key: string): Material {
    const material = this.materials.get(key)
    if (!material) throw new Error(`Unknown material: ${key}`)
    return material
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    for (const material of this.materials.values()) material.dispose()
  }
}
