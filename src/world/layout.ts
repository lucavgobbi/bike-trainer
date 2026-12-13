/** Plain-data description of one road chunk: what a theme decides, with no meshes and no colours. */

export type StripKind = 'road' | 'ground' | 'promenade' | 'water'

/** A ribbon along the road. innerM and outerM are signed lateral offsets (inner < outer), dyM a vertical offset. */
export interface StripLayout {
  kind: StripKind
  innerM: number
  outerM: number
  dyM: number
}

export interface BuildingPlacement {
  distanceM: number
  lengthM: number
  depthM: number
  heightM: number
  setbackM: number
  colorIndex: number
  side: 1 | -1
}

export interface ChunkLayout {
  index: number
  fromM: number
  toM: number
  /** In draw order. */
  strips: StripLayout[]
  /** Centre-line dashes over [fromM, toM]. */
  dashes: boolean
  buildings: BuildingPlacement[]
  /** +1 = water on the right of the direction of travel. */
  waterSide: 1 | -1
}
