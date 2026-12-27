import { chunkRange } from '../../../../chunks'
import type { ChunkLayout } from '../../../../layout'
import { ROAD_HALF_WIDTH_M } from '../../../../meshArrays'
import type { RoadPath } from '../../../../roadPath'

export const FAR_M = 450
const GROUND_DY_M = -0.08

/** The road and grass on both sides; the fields, farms and the rest are the theme's own scenery on top. No water. */
export function countrysideLayout(path: RoadPath, chunkIndex: number): ChunkLayout {
  const { from, to } = chunkRange(chunkIndex, path.lengthM)
  return {
    index: chunkIndex,
    fromM: from,
    toM: to,
    strips: [
      { kind: 'road', innerM: -ROAD_HALF_WIDTH_M, outerM: ROAD_HALF_WIDTH_M, dyM: 0 },
      { kind: 'ground', innerM: ROAD_HALF_WIDTH_M, outerM: FAR_M, dyM: GROUND_DY_M },
      { kind: 'ground', innerM: -FAR_M, outerM: -ROAD_HALF_WIDTH_M, dyM: GROUND_DY_M },
    ],
    dashes: true,
    buildings: [],
    waterSide: 1, // unused: there is no water here
  }
}
