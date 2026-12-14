import { Material, MeshDepthMaterial, RGBADepthPacking, type ShaderMaterial } from 'three'
import { createOutlineMaterial, OUTLINE_COLOR } from '../../outline'
import { createToonMaterial } from '../../toon'
import type { ThemeMaterials, ThemeMaterialsContext } from '../../theme'
import { patchBobShader } from './bobShader'
import { patchFacadeShader } from './facadeShader'
import { WATERFRONT_COLORS } from './palette'
import { createWaterMaterial } from './water'

export const OUTLINE_THICKNESS_M = { building: 0.12, kerb: 0.03 }

/** A program cache key that keeps three's own key (it tells patched programs apart) and adds ours. */
const cacheKey = (m: Material, tag: string) => () => `${tag}:${Material.prototype.customProgramCacheKey.call(m)}`

/** The Waterfront's materials: textured road, grass and paving, animated water, interior-mapped facades, bobbing boats. */
export function createWaterfrontMaterials({ gradientMap: g, textures }: ThemeMaterialsContext): ThemeMaterials {
  const materials: Record<string, Material> = {}
  let water: ShaderMaterial | undefined
  const bobTime = { value: 0 } // shared with the boats' bob shader
  try {
    materials.road = createToonMaterial(g, { map: textures.asphalt })
    materials.ground = createToonMaterial(g, { map: textures.grass, polygonOffset: { factor: 1, units: 1 } })
    materials.promenade = createToonMaterial(g, { map: textures.paving, polygonOffset: { factor: 1, units: 1 } })
    water = createWaterMaterial(WATERFRONT_COLORS)
    materials.water = water
    // vertex colours are linear and multiply the map: the facade map is near-white
    const buildings = createToonMaterial(g, { map: textures.windows, vertexColors: true })
    buildings.onBeforeCompile = patchFacadeShader // interior-mapped windows; the facade atlas is its map
    buildings.customProgramCacheKey = () => 'modern-facade'
    materials.buildings = buildings
    materials.markings = createToonMaterial(g, { color: WATERFRONT_COLORS.markings, map: textures.paint, polygonOffset: { factor: -1, units: -1 } })
    materials.props = createToonMaterial(g, { vertexColors: true })
    const boats = createToonMaterial(g, { vertexColors: true })
    boats.onBeforeCompile = patchBobShader(bobTime) // boats, buoys and gulls move in the vertex shader
    boats.customProgramCacheKey = cacheKey(boats, 'modern-bob')
    materials.boats = boats
    // the shadow pass needs the same bob, or the shadows of moving boats stay rigid
    const boatsDepth = new MeshDepthMaterial({ depthPacking: RGBADepthPacking })
    boatsDepth.onBeforeCompile = patchBobShader(bobTime)
    boatsDepth.customProgramCacheKey = cacheKey(boatsDepth, 'modern-bob-depth')
    materials.boatsDepth = boatsDepth
    materials.outlineBuilding = createOutlineMaterial(OUTLINE_COLOR, OUTLINE_THICKNESS_M.building)
    materials.outlineKerb = createOutlineMaterial(OUTLINE_COLOR, OUTLINE_THICKNESS_M.kerb)
  } catch (err) {
    for (const m of Object.values(materials)) m.dispose() // a half-built set must not leak
    throw err
  }
  return {
    materials,
    update(timeS) {
      if (water) water.uniforms.timeS.value = timeS
      bobTime.value = timeS
    },
  }
}
