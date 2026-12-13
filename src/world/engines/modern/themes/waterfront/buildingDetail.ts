import { boxMesh, mergeMeshes, type MeshArrays } from '../../../../meshArrays'
import type { BuildingPlacement } from '../../../../layout'
import { mixSeed, mulberry32 } from '../../../../rng'
import { roadAt, type RoadPath } from '../../../../roadPath'
import { facadeVariant, withFacade } from './facade'
import { hexToLinearRgb } from '../../palette'
import { WATERFRONT_COLORS } from './palette'
import { BLANK_FACADE_UV } from '../../textures'
import { gableRoofMesh, type V3 } from '../../shapes'

export const GROUND_FLOOR_M = 3.5
export const ROOF_MAX_M = 2.5
const PARAPET_H = 0.6
const PARAPET_T = 0.3
const ROOF_GREY: V3 = hexToLinearRgb(0xb9c0cc)

/** Roof parts sample a window-free part of the facade map instead of getting windows of their own. */
const blank = (m: MeshArrays): MeshArrays => {
  const uvs = new Float32Array(m.uvs!.length)
  for (let i = 0; i < uvs.length; i += 2) {
    uvs[i] = BLANK_FACADE_UV[0]
    uvs[i + 1] = BLANK_FACADE_UV[1]
  }
  return { ...m, uvs }
}

const scale = (c: V3, k: number): V3 => [c[0] * k, c[1] * k, c[2] * k]

/**
 * Roofs and a darker ground-floor band for every building. Each building's roll depends on the seed and on where it
 * stands (not on its index), so the detail of a building is the same whichever list it comes in.
 */
export function buildingDetailMesh(path: RoadPath, placements: readonly BuildingPlacement[], seed: number): MeshArrays {
  const parts: MeshArrays[] = []
  const colors = WATERFRONT_COLORS.buildings
  for (const p of placements) {
    const variant = facadeVariant(seed, p)
    const first = parts.length
    const rng = mulberry32(mixSeed(seed, Math.round(p.distanceM * 100)))
    const node = roadAt(path, p.distanceM + p.lengthM / 2)
    const h = node.headingRad
    const s = Math.sin(h)
    const c = Math.cos(h)
    const lateral = p.side * (p.setbackM + p.depthM / 2)
    const cx = node.x + c * lateral
    const cz = node.z + s * lateral
    const topY = node.y + p.heightM
    const base = hexToLinearRgb(colors[p.colorIndex % colors.length])
    const at = (a: number, cc: number): [number, number] => [cx + s * a + c * cc, cz - c * a + s * cc]
    const box = (a: number, cc: number, y0: number, sizeAlong: number, sizeUp: number, sizeAcross: number, color: V3, roof = true) => {
      const [x, z] = at(a, cc)
      const m = boxMesh({ cx: x, cy: y0 + sizeUp / 2, cz: z, sizeAlong, sizeUp, sizeAcross, headingRad: h, color, uvs: true, uvOriginY: node.y, uvTop: BLANK_FACADE_UV })
      return roof ? blank(m) : m
    }

    // darker ground floor, a hair proud of the wall
    parts.push(box(0, 0, node.y, p.lengthM + 0.06, GROUND_FLOOR_M, p.depthM + 0.06, scale(base, 0.75), false))

    const kind = Math.floor(rng() * 3)
    if (kind === 0) {
      const L = p.lengthM
      const D = p.depthM
      parts.push(box(0, D / 2 - PARAPET_T / 2, topY, L, PARAPET_H, PARAPET_T, ROOF_GREY))
      parts.push(box(0, -D / 2 + PARAPET_T / 2, topY, L, PARAPET_H, PARAPET_T, ROOF_GREY))
      parts.push(box(L / 2 - PARAPET_T / 2, 0, topY, PARAPET_T, PARAPET_H, D - 2 * PARAPET_T, ROOF_GREY))
      parts.push(box(-L / 2 + PARAPET_T / 2, 0, topY, PARAPET_T, PARAPET_H, D - 2 * PARAPET_T, ROOF_GREY))
    } else if (kind === 1) {
      const [x, z] = at(0, 0)
      parts.push(
        blank(
          gableRoofMesh({
            cx: x, cy: topY, cz: z, headingRad: h, sizeAlong: p.lengthM, sizeAcross: p.depthM,
            rise: 1.2 + rng() * 1.0, color: scale(base, 0.6), uvs: true,
          }),
        ),
      )
    } else {
      const a = (rng() - 0.5) * p.lengthM * 0.4
      const cc = (rng() - 0.5) * p.depthM * 0.4
      parts.push(box(a, cc, topY, p.lengthM * 0.3, 1.5 + rng() * (ROOF_MAX_M - 1.5), p.depthM * 0.3, ROOF_GREY))
    }
    for (let i = first; i < parts.length; i++) parts[i] = withFacade(parts[i], variant)
  }
  return mergeMeshes(parts, { primitives: true })
}
