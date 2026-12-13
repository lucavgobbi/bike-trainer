import type { SkyLook } from '../../sky'
import type { ModernTheme } from '../../theme'
import { createCountrysideMaterials } from './materials'
import { countrysideLayout } from './layout'
import { COUNTRYSIDE_COLORS } from './palette'
import { countrysideScenery } from './scenery'

/** Three rolling ridges, nearest last: blue-grey far hills, then greener ones, then the near green swell. */
export const COUNTRYSIDE_SKY: SkyLook = {
  horizon: COUNTRYSIDE_COLORS.skyHorizon,
  zenith: COUNTRYSIDE_COLORS.skyZenith,
  seed: 20261216,
  layers: [
    { name: 'hills-far', kind: 'hills', radiusM: 570, aboveM: [14, 70], color: 0xaecde0, columns: 96, rate: 0.25, renderOrder: -9 },
    { name: 'hills-mid', kind: 'hills', radiusM: 520, aboveM: [8, 50], color: 0x93c7a4, columns: 96, rate: 0.5, renderOrder: -8 },
    { name: 'hills-near', kind: 'hills', radiusM: 450, aboveM: [3, 28], color: 0x7bbf78, columns: 96, rate: 0.85, renderOrder: -7 },
  ],
}

/** Rolling farmland: patchwork fields, hedges and fences, farmsteads, grazing animals and wind turbines. */
export const countryside: ModernTheme = {
  id: 'countryside',
  sky: COUNTRYSIDE_SKY,
  fogNear: 160,
  fogFar: 640,
  buildLayout: countrysideLayout,
  buildScenery: countrysideScenery,
  createMaterials: createCountrysideMaterials,
}
