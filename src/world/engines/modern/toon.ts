import { DataTexture, MeshToonMaterial, NearestFilter, RedFormat, UnsignedByteType, type Texture } from 'three'

/** Three flat tone bands: shadow, mid, lit. */
export function createGradientMap(): DataTexture {
  const map = new DataTexture(new Uint8Array([90, 175, 255]), 3, 1, RedFormat, UnsignedByteType)
  map.minFilter = NearestFilter
  map.magFilter = NearestFilter
  map.generateMipmaps = false
  map.needsUpdate = true
  return map
}

export interface ToonSpec {
  color?: number
  map?: Texture
  vertexColors?: boolean
  polygonOffset?: { factor: number; units: number }
}

export function createToonMaterial(gradientMap: DataTexture, spec: ToonSpec): MeshToonMaterial {
  const material = new MeshToonMaterial({
    color: spec.color ?? 0xffffff,
    map: spec.map ?? null,
    vertexColors: spec.vertexColors ?? false,
    gradientMap,
  })
  if (spec.polygonOffset) {
    material.polygonOffset = true
    material.polygonOffsetFactor = spec.polygonOffset.factor
    material.polygonOffsetUnits = spec.polygonOffset.units
  }
  return material
}
