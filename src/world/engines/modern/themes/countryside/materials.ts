import type { CanvasTexture, Material, ShaderMaterial } from 'three'
import { createOutlineMaterial } from '../../outline'
import type { ThemeMaterials, ThemeMaterialsContext } from '../../theme'
import { createToonMaterial } from '../../toon'
import { patchBobShader, patchSpinShader } from './animShader'
import { createFieldTexture } from './fieldTexture'
import { COUNTRYSIDE_COLORS } from './palette'

export const FARM_OUTLINE_COLOR = 0x1c2230
export const FARM_OUTLINE_THICKNESS_M = 0.09

/** Road, verge and fields; vertex-coloured props; animals that nod and turbines that turn (both in the vertex shader). */
export function createCountrysideMaterials({ gradientMap: g, textures, makeCanvas, anisotropy }: ThemeMaterialsContext): ThemeMaterials {
  const materials: Record<string, Material> = {}
  let fieldMap: CanvasTexture | undefined
  const time = { value: 0 } // one clock for the animals and the turbines
  try {
    fieldMap = createFieldTexture(makeCanvas, anisotropy)
    materials.road = createToonMaterial(g, { map: textures.asphalt })
    materials.ground = createToonMaterial(g, { map: textures.grass, polygonOffset: { factor: 2, units: 2 } })
    materials.fields = createToonMaterial(g, { map: fieldMap, vertexColors: true, polygonOffset: { factor: 1, units: 1 } })
    materials.markings = createToonMaterial(g, { color: COUNTRYSIDE_COLORS.markings, map: textures.paint, polygonOffset: { factor: -1, units: -1 } })
    materials.props = createToonMaterial(g, { vertexColors: true })
    const animals = createToonMaterial(g, { vertexColors: true })
    animals.onBeforeCompile = patchBobShader(time)
    animals.customProgramCacheKey = () => 'countryside-bob'
    materials.animals = animals
    const turbines = createToonMaterial(g, { vertexColors: true })
    turbines.onBeforeCompile = patchSpinShader(time)
    turbines.customProgramCacheKey = () => 'countryside-spin'
    materials.turbines = turbines
    materials.outlineFarm = createOutlineMaterial(FARM_OUTLINE_COLOR, FARM_OUTLINE_THICKNESS_M) as ShaderMaterial
  } catch (err) {
    for (const m of Object.values(materials)) m.dispose()
    fieldMap?.dispose()
    throw err
  }
  return {
    materials,
    update(timeS) {
      time.value = timeS
    },
    dispose() {
      fieldMap?.dispose()
    },
  }
}
