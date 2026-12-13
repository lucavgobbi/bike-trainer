import type { ChunkLayout } from '../../layout'
import type { RoadPath } from '../../roadPath'

export interface RetroPalette {
  sky: number
  fog: number
  buildings: readonly number[]
}

/** What a 90s theme supplies: where things go (usually a shared layout helper), and the colours and fog to draw them with. */
export interface RetroTheme {
  id: string
  palette: RetroPalette
  fogNear: number
  fogFar: number
  buildLayout(path: RoadPath, chunkIndex: number, seed: number): ChunkLayout
}
