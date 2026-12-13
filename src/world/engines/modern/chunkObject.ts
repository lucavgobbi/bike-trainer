import { BufferAttribute, BufferGeometry, Group, Mesh } from 'three'
import type { ChunkLayout, StripKind } from '../../layout'
import {
  boxMesh, buildDashes, buildStrip, clampLateral, EMPTY_MESH, mergeMeshes, sectionDistances, UV_TILE_M, type MeshArrays,
} from '../../meshArrays'
import { CAMERA_BACK_M, CAMERA_HEIGHT_M, MAX_YAW_LAG_RAD } from '../../chaseCamera'
import { roadAt, type RoadPath } from '../../roadPath'
import { crosswalkDistances, crosswalkMesh } from './streetscape'
import { buildingDetailMesh } from './buildingDetail'
import { facadeVariant, withFacade } from './facade'
import { extrasForChunk, type ExtraKind } from './extras'
import type { ModernMaterials } from './materials'
import { addOutline } from './outline'
import { hexToLinearRgb, MODERN_COLORS } from './palette'
import { BLANK_FACADE_UV } from './textures'

const FOUNDATION_M = 3
const WALL_STEP_M = 10
const STRIP_ORDER: StripKind[] = ['road', 'ground', 'promenade', 'water']
const RECEIVES_ONLY = new Set(['road', 'ground', 'promenade', 'markings', 'kerbs'])
const MATERIAL_OF: Record<string, string> = { kerbs: 'props', lamps: 'props', trees: 'props', railing: 'props', furniture: 'props', rocks: 'props' }
const OUTLINE_OF: Record<string, string> = { buildings: 'outlineBuilding', kerbs: 'outlineKerb' }

function buildingsMesh(path: RoadPath, layout: ChunkLayout, seed: number): MeshArrays {
  const colors = MODERN_COLORS.buildings
  return mergeMeshes(
    layout.buildings.map((p) => {
      const node = roadAt(path, p.distanceM + p.lengthM / 2)
      const lateral = p.side * (p.setbackM + p.depthM / 2)
      const baseY = node.y - FOUNDATION_M
      const topY = node.y + p.heightM
      const box = boxMesh({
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
      return withFacade(box, facadeVariant(seed, p))
    }),
    { primitives: true },
  )
}

/**
 * Water UVs: v is the distance past the point where the water first shows over the promenade edge (negative while
 * the edge still hides it), which is where the foam band starts.
 */
function revealUvs(mesh: MeshArrays, layout: ChunkLayout): MeshArrays {
  const water = layout.strips.filter((s) => s.kind === 'water')
  const promenade = layout.strips.find((s) => s.kind === 'promenade')
  if (!mesh.uvs || water.length === 0) return mesh
  const edgeM = Math.min(...water.map((s) => Math.min(Math.abs(s.innerM), Math.abs(s.outerM))))
  const startM = promenade ? waterRevealM(edgeM, promenade.dyM, water[0].dyM) : 0
  const uvs = mesh.uvs.slice()
  for (let i = 1; i < uvs.length; i += 2) uvs[i] = (Math.abs(uvs[i]) * UV_TILE_M - edgeM - startM) / UV_TILE_M
  return { ...mesh, uvs }
}

/** The layout's own water level: engines draw the theme's water where the theme put it. */
function waterDy(layout: ChunkLayout, fallback: number): number {
  const water = layout.strips.find((s) => s.kind === 'water')
  return water ? water.dyM : fallback
}

/**
 * How far past the quay wall the water starts to show over the promenade edge, for the chase camera. From a camera
 * `CAMERA_HEIGHT_M` above the road, the edge hides everything within edge x drop / height beyond the wall; the camera
 * can also sit off the road's centre line (it trails the rider and lags into bends), so the worst case is taken for
 * the camera on the far side from the water. The foam band starts there.
 */
export function waterRevealM(edgeM: number, promenadeDyM: number, waterDyM: number): number {
  const heightAbovePromenade = CAMERA_HEIGHT_M - promenadeDyM
  const dropM = promenadeDyM - waterDyM
  if (!(dropM > 0) || !(heightAbovePromenade > 0)) return 0
  const cameraOffsetM = CAMERA_BACK_M * Math.sin(MAX_YAW_LAG_RAD)
  return ((edgeM + cameraOffsetM) * dropM) / heightAbovePromenade
}

/** The quay wall: a vertical face along the promenade's water edge, from the promenade down to the layout's water level. Paving UVs. */
export function quayWallMesh(path: RoadPath, layout: ChunkLayout): MeshArrays {
  const promenade = layout.strips.find((s) => s.kind === 'promenade')
  if (!promenade) return EMPTY_MESH
  const side = layout.waterSide
  const edgeM = Math.max(Math.abs(promenade.innerM), Math.abs(promenade.outerM))
  const topDy = promenade.dyM
  const bottomDy = waterDy(layout, topDy)
  if (!(bottomDy < topDy)) return EMPTY_MESH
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
          buildStrip(path, fromM, toM, { innerM: s.innerM, outerM: s.outerM, dyM: s.dyM, uvs: true }),
        ),
    ),
  }))
  const promenade = layers.find((l) => l.key === 'promenade')!
  if (promenade.mesh.indices.length) promenade.mesh = mergeMeshes([promenade.mesh, quayWallMesh(path, layout)])
  const water = layers.find((l) => l.key === 'water')!
  water.mesh = revealUvs(water.mesh, layout)
  layers.push({ key: 'buildings', mesh: layout.buildings.length
      ? mergeMeshes([buildingsMesh(path, layout, seed), buildingDetailMesh(path, layout.buildings, seed)], { primitives: true })
      : EMPTY_MESH })
  const paint = [
    layout.dashes ? buildDashes(path, fromM, toM, { uvs: true }) : EMPTY_MESH,
    crosswalkMesh(path, crosswalkDistances(path, layout, seed)), // zebra stripes: the one thing painted across the road
  ].filter((m) => m.indices.length > 0)
  layers.push({ key: 'markings', mesh: paint.length ? mergeMeshes(paint) : EMPTY_MESH })
  const extras = extrasForChunk(path, layout, seed)
  for (const kind of ['kerbs', 'lamps', 'trees', 'railing', 'furniture', 'rocks', 'boats'] as ExtraKind[]) layers.push({ key: kind, mesh: extras[kind].mesh })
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
    if (mesh.facade) geometry.setAttribute(key === 'boats' ? 'aBob' : 'aFacade', new BufferAttribute(mesh.facade, 2))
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
