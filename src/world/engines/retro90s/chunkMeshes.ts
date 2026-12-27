import type { ChunkLayout } from '../../layout'
import {
  boxMesh, buildDashes, buildStrip, mergeMeshes, EMPTY_MESH, type MeshArrays,
} from '../../meshArrays'
import { roadAt, type RoadPath } from '../../roadPath'
import type { RetroTheme } from './theme'
import { hexToLinearRgb, RETRO_COLORS } from './palette'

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

const FOUNDATION_M = 3

/** One shared material per layer key. */
export const RETRO_MATERIALS: Record<string, MaterialSpec> = {
  road: { color: RETRO_COLORS.road },
  ground: { color: RETRO_COLORS.ground, polygonOffset: { factor: 1, units: 1 } },
  water: { color: RETRO_COLORS.water },
  // vertex colours are already linear and Lambert multiplies them by material.color: keep it white
  buildings: { color: 0xffffff, vertexColors: true },
  markings: { color: RETRO_COLORS.markings, polygonOffset: { factor: -1, units: -1 } },
}

function buildingsMesh(path: RoadPath, layout: ChunkLayout, look: Pick<RetroTheme, 'palette'>): MeshArrays {
  return mergeMeshes(
    layout.buildings.map((p) => {
      const node = roadAt(path, p.distanceM + p.lengthM / 2)
      const lateral = p.side * (p.setbackM + p.depthM / 2)
      const baseY = node.y - FOUNDATION_M
      const topY = node.y + p.heightM
      return boxMesh({
        cx: node.x + Math.cos(node.headingRad) * lateral,
        cy: (baseY + topY) / 2,
        cz: node.z + Math.sin(node.headingRad) * lateral,
        sizeAlong: p.lengthM,
        sizeUp: topY - baseY,
        sizeAcross: p.depthM,
        headingRad: node.headingRad,
        color: hexToLinearRgb(look.palette.buildings[p.colorIndex]),
      })
    }),
  )
}

/** The 90s look: five layers; promenade is drawn as ground. */
export function layoutToLayers(path: RoadPath, layout: ChunkLayout, look: Pick<RetroTheme, 'palette'>): ChunkLayer[] {
  const { fromM, toM } = layout
  const strips = (...kinds: string[]) =>
    layout.strips
      .filter((s) => kinds.includes(s.kind))
      .map((s) => buildStrip(path, fromM, toM, { innerM: s.innerM, outerM: s.outerM, dyM: s.dyM, reach: s.kind !== 'road' }))
  return [
    { key: 'road', mesh: mergeMeshes(strips('road')) },
    { key: 'ground', mesh: mergeMeshes(strips('ground', 'promenade')) },
    { key: 'water', mesh: mergeMeshes(strips('water')) },
    { key: 'buildings', mesh: layout.buildings.length ? buildingsMesh(path, layout, look) : EMPTY_MESH },
    { key: 'markings', mesh: layout.dashes ? buildDashes(path, fromM, toM) : EMPTY_MESH },
  ]
}
