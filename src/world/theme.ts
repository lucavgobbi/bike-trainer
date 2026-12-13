import type { MeshArrays } from './meshArrays'
import type { RoadPath } from './roadPath'

/** polygonOffset only when non-zero values are given. */
export interface MaterialSpec {
  color: number
  vertexColors?: boolean
  polygonOffset?: { factor: number; units: number }
}

export interface ChunkLayer {
  key: string
  mesh: MeshArrays
}

export interface Theme {
  id: string
  skyColor: number
  fogColor: number
  fogNear: number
  fogFar: number
  /** One shared material per layer key. */
  materials: Record<string, MaterialSpec>
  buildChunk(path: RoadPath, chunkIndex: number, seed: number): ChunkLayer[]
}
