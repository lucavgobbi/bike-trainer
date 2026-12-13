import { waterfrontLayout } from '../../../../themes/waterfrontLayout'
import type { RetroTheme } from '../../theme'

export const WATERFRONT_PALETTE = {
  sky: 0x9fd0f0,
  fog: 0x9fd0f0,
  buildings: [0xd9d2c5, 0xc9b8a6, 0xb5c4cf, 0xe3c9a8, 0x9fb0a0, 0xcfd6dc],
}

/** The seafront road: water on one side, blocky buildings on the other. */
export const waterfront: RetroTheme = {
  id: 'waterfront',
  palette: WATERFRONT_PALETTE,
  fogNear: 120,
  fogFar: 520,
  buildLayout: waterfrontLayout,
}
