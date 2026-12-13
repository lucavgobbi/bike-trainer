import { waterfrontLayout } from '../../../../themes/waterfrontLayout'
import type { SkyLook } from '../../sky'
import type { ModernTheme } from '../../theme'
import { createWaterfrontMaterials } from './materials'
import { WATERFRONT_COLORS } from './palette'
import { layoutToLayers } from './scenery'

/** Nearest layer last. Colours are the atmosphere's: the nearer, the less haze. */
export const WATERFRONT_SKY: SkyLook = {
  horizon: WATERFRONT_COLORS.skyHorizon,
  zenith: WATERFRONT_COLORS.skyZenith,
  seed: 20261214,
  layers: [
    { name: 'hills', kind: 'hills', radiusM: 560, aboveM: [8, 52], color: 0xa9cdd0, columns: 96, rate: 0.3, renderOrder: -9 },
    { name: 'skyline-far', kind: 'city', radiusM: 500, aboveM: [6, 46], color: 0xb4c6e0, columns: 120, rate: 0.55, renderOrder: -8 },
    { name: 'skyline-mid', kind: 'city', radiusM: 400, aboveM: [4, 34], color: 0x98b0d2, columns: 96, rate: 0.9, renderOrder: -7 },
  ],
}

/** A sunny quay: water and boats on one side, palms and a city skyline on the other. */
export const waterfront: ModernTheme = {
  id: 'waterfront',
  sky: WATERFRONT_SKY,
  fogNear: 120,
  fogFar: 520,
  buildLayout: waterfrontLayout,
  buildScenery: layoutToLayers,
  createMaterials: createWaterfrontMaterials,
}
