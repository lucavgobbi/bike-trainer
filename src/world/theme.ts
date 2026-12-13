import type { ChunkLayout } from './layout'
import type { RoadPath } from './roadPath'

export interface ThemePalette {
  sky: number
  fog: number
  water: number
  ground: number
  promenade: number
  road: number
  markings: number
  buildings: readonly number[]
}

/** What an engine needs to know about a theme to draw it. */
export interface ThemeLook {
  id: string
  palette: ThemePalette
  fogNear: number
  fogFar: number
}

export interface Theme extends ThemeLook {
  buildLayout(path: RoadPath, chunkIndex: number, seed: number): ChunkLayout
}
