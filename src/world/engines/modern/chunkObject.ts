import { BufferAttribute, BufferGeometry, Group, Mesh } from 'three'
import type { ChunkLayout, StripKind } from '../../layout'
import {
  boxMesh, buildDashes, buildStrip, clampLateral, EMPTY_MESH, mergeMeshes, sectionDistances, UV_TILE_M, type MeshArrays,
} from '../../meshArrays'
import { roadAt, type RoadPath } from '../../roadPath'
import { buildingDetailMesh } from './buildingDetail'
import { extrasForChunk, type ExtraKind } from './extras'
import type { ModernMaterials } from './materials'
import { addOutline } from './outline'
import { hexToLinearRgb, MODERN_COLORS } from './palette'
import { BLANK_FACADE_UV } from './textures'

const FOUNDATION_M = 3
/** The water sits this far below the promenade: a low quay wall, so the waterline and its foam can be seen from the road. */
export const QUAY_DROP_M = 0.35
const WALL_STEP_M = 10
const STRIP_ORDER: StripKind[] = ['road', 'ground', 'promenade', 'water']
const RECEIVES_ONLY = new Set(['road', 'ground', 'promenade', 'markings', 'kerbs'])
const MATERIAL_OF: Record<string, string> = { kerbs: 'props', lamps: 'props', trees: 'props', railing: 'props' }
const OUTLINE_OF: Record<string, string> = { buildings: 'outlineBuilding', kerbs: 'outlineKerb' }

function buildingsMesh(path: RoadPath, layout: ChunkLayout): MeshArrays {
  const colors = MODERN_COLORS.buildings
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
        color: hexToLinearRgb(colors[p.colorIndex % colors.length]),
        uvs: true,
        uvOriginY: node.y, // a window row starts at street level, not at the foundation
        uvTop: BLANK_FACADE_UV, // no windows on the roof
      })
    }),
    { primitives: true },
  )
}

/** Water UVs: v becomes the distance from the shore (the strip's nearest edge to the road), which the foam reads. */
function shoreUvs(mesh: MeshArrays, layout: ChunkLayout): MeshArrays {
  const water = layout.strips.filter((s) => s.kind === 'water')
  if (!mesh.uvs || water.length === 0) return mesh
  const edgeM = Math.min(...water.map((s) => Math.min(Math.abs(s.innerM), Math.abs(s.outerM))))
  const uvs = mesh.uvs.slice()
  for (let i = 1; i < uvs.length; i += 2) uvs[i] = (Math.abs(uvs[i]) * UV_TILE_M - edgeM) / UV_TILE_M
  return { ...mesh, uvs }
}

/** Where the water is drawn: a little below the promenade when there is one. */
function waterDy(layout: ChunkLayout, fallback: number): number {
  const promenade = layout.strips.find((s) => s.kind === 'promenade')
  return promenade ? promenade.dyM - QUAY_DROP_M : fallback
}

/** The quay wall: a vertical face along the promenade's water edge, from the promenade down to the water. Paving UVs. */
export function quayWallMesh(path: RoadPath, layout: ChunkLayout): MeshArrays {
  const promenade = layout.strips.find((s) => s.kind === 'promenade')
  if (!promenade) return EMPTY_MESH
  const side = layout.waterSide
  const edgeM = Math.max(Math.abs(promenade.innerM), Math.abs(promenade.outerM))
  const topDy = promenade.dyM
  const bottomDy = waterDy(layout, topDy)
  const dists = sectionDistances(layout.fromM, layout.toM, WALL_STEP_M)
  const n = dists.length
  if (n < 2) return EMPTY_MESH
  const positions = new Float32Array(n * 6)
  const normals = new Float32Array(n * 6)
  const uvs = new Float32Array(n * 4)
  const indices = new Uint32Array((n - 1) * 6)
  dists.forEach((d, k) => {
    const node = roadAt(path, d)
    const lateral = clampLateral(side * edgeM, node.curvature)
    const across = [Math.cos(node.headingRad), Math.sin(node.headingRad)]
    for (let end = 0; end < 2; end++) {
      const o = (k * 2 + end) * 3
      const y = node.y + (end === 0 ? topDy : bottomDy)
      positions.set([node.x + across[0] * lateral, y, node.z + across[1] * lateral], o)
      normals.set([side * across[0], 0, side * across[1]], o) // faces the water
      uvs.set([d / UV_TILE_M, (topDy - (end === 0 ? topDy : bottomDy)) / UV_TILE_M], (k * 2 + end) * 2)
    }
  })
  for (let k = 0; k < n - 1; k++) {
    const t0 = k * 2
    const t1 = (k + 1) * 2
    // (top_k, bottom_k, top_k+1) faces +across; flip for the other side
    if (side === 1) indices.set([t0, t0 + 1, t1, t1, t0 + 1, t1 + 1], k * 6)
    else indices.set([t0, t1, t0 + 1, t1, t1 + 1, t0 + 1], k * 6)
  }
  return { positions, normals, indices, uvs }
}

/** One mesh per strip kind present, one merged buildings mesh and one for the dashes; empty ones are skipped. */
export function layoutToLayers(path: RoadPath, layout: ChunkLayout, seed = 0): { key: string; mesh: MeshArrays }[] {
  const { fromM, toM } = layout
  const layers: { key: string; mesh: MeshArrays }[] = STRIP_ORDER.map((kind) => ({
    key: kind,
    mesh: mergeMeshes(
      layout.strips
        .filter((s) => s.kind === kind)
        .map((s) =>
          buildStrip(path, fromM, toM, { innerM: s.innerM, outerM: s.outerM, dyM: kind === 'water' ? waterDy(layout, s.dyM) : s.dyM, uvs: true }),
        ),
    ),
  }))
  const promenade = layers.find((l) => l.key === 'promenade')!
  if (promenade.mesh.indices.length) promenade.mesh = mergeMeshes([promenade.mesh, quayWallMesh(path, layout)])
  const water = layers.find((l) => l.key === 'water')!
  water.mesh = shoreUvs(water.mesh, layout)
  layers.push({ key: 'buildings', mesh: layout.buildings.length
      ? mergeMeshes([buildingsMesh(path, layout), buildingDetailMesh(path, layout.buildings, seed)], { primitives: true })
      : EMPTY_MESH })
  layers.push({ key: 'markings', mesh: layout.dashes ? buildDashes(path, fromM, toM) : EMPTY_MESH })
  const extras = extrasForChunk(path, layout, seed)
  for (const kind of ['kerbs', 'lamps', 'trees', 'railing'] as ExtraKind[]) layers.push({ key: kind, mesh: extras[kind].mesh })
  return layers
}

export function buildChunkObject(path: RoadPath, layout: ChunkLayout, materials: ModernMaterials, seed = 0): Group {
  const group = new Group()
  group.name = 'chunk'
  for (const { key, mesh } of layoutToLayers(path, layout, seed)) {
    if (mesh.indices.length === 0) continue
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new BufferAttribute(mesh.positions, 3))
    geometry.setAttribute('normal', new BufferAttribute(mesh.normals, 3))
    if (mesh.colors) geometry.setAttribute('color', new BufferAttribute(mesh.colors, 3))
    if (mesh.uvs) geometry.setAttribute('uv', new BufferAttribute(mesh.uvs, 2))
    geometry.setIndex(new BufferAttribute(mesh.indices, 1))
    if (mesh.primitives) geometry.userData.primitives = mesh.primitives // outline welding only inside one primitive
    const object = new Mesh(geometry, materials.get(MATERIAL_OF[key] ?? key))
    object.name = key
    object.receiveShadow = key !== 'water'
    object.castShadow = !RECEIVES_ONLY.has(key) && key !== 'water'
    if (OUTLINE_OF[key]) addOutline(object, materials.get(OUTLINE_OF[key]))
    group.add(object)
  }
  return group
}

/** Frees the chunk's geometry; materials and textures are shared and owned by the engine. */
export function disposeChunkObject(group: Group): void {
  group.removeFromParent()
  group.traverse((o) => {
    if (o instanceof Mesh && o.name !== 'outline') o.geometry.dispose() // outlines share their parent's geometry
  })
}
