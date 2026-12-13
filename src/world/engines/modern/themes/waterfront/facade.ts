import type { MeshArrays } from '../../../../meshArrays'
import type { BuildingPlacement } from '../../../../layout'
import { mixSeed, mulberry32 } from '../../../../rng'
import { FACADE_STYLES } from '../../textures'

export interface FacadeVariant {
  /** Wall style: 0 brick, 1 plaster, 2 panels. */
  style: number
  /** 0..1; the shader hashes it with the window cell for each window's room and state. */
  seed: number
}

/** A building's facade depends on the seed and on where it stands (not on its index), like its roof does. */
export function facadeVariant(seed: number, p: BuildingPlacement): FacadeVariant {
  const rng = mulberry32(mixSeed(seed ^ 0x2f4a, Math.round(p.distanceM * 100)))
  return { style: Math.floor(rng() * FACADE_STYLES), seed: rng() }
}

/** Stamps the variant on every vertex of a building part (the building shader reads it as `aFacade`). */
export function withFacade(mesh: MeshArrays, v: FacadeVariant): MeshArrays {
  const facade = new Float32Array((mesh.positions.length / 3) * 2)
  for (let i = 0; i < facade.length; i += 2) {
    facade[i] = v.style
    facade[i + 1] = v.seed
  }
  return { ...mesh, facade }
}
