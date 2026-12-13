import { BufferAttribute, BufferGeometry, Group, Mesh } from 'three'
import type { ChunkLayout, StripKind } from '../../layout'
import { boxMesh, buildDashes, buildStrip, EMPTY_MESH, mergeMeshes, type MeshArrays } from '../../meshArrays'
import { roadAt, type RoadPath } from '../../roadPath'
import type { ModernMaterials } from './materials'
import { hexToLinearRgb, MODERN_COLORS } from './palette'

const FOUNDATION_M = 3
const STRIP_ORDER: StripKind[] = ['road', 'ground', 'promenade', 'water']
const RECEIVES_ONLY = new Set(['road', 'ground', 'promenade', 'markings'])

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
      })
    }),
  )
}

/** One mesh per strip kind present, one merged buildings mesh and one for the dashes; empty ones are skipped. */
export function layoutToLayers(path: RoadPath, layout: ChunkLayout): { key: string; mesh: MeshArrays }[] {
  const { fromM, toM } = layout
  const layers: { key: string; mesh: MeshArrays }[] = STRIP_ORDER.map((kind) => ({
    key: kind,
    mesh: mergeMeshes(
      layout.strips
        .filter((s) => s.kind === kind)
        .map((s) => buildStrip(path, fromM, toM, { innerM: s.innerM, outerM: s.outerM, dyM: s.dyM, uvs: true })),
    ),
  }))
  layers.push({ key: 'buildings', mesh: layout.buildings.length ? buildingsMesh(path, layout) : EMPTY_MESH })
  layers.push({ key: 'markings', mesh: layout.dashes ? buildDashes(path, fromM, toM) : EMPTY_MESH })
  return layers
}

export function buildChunkObject(path: RoadPath, layout: ChunkLayout, materials: ModernMaterials): Group {
  const group = new Group()
  group.name = 'chunk'
  for (const { key, mesh } of layoutToLayers(path, layout)) {
    if (mesh.indices.length === 0) continue
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new BufferAttribute(mesh.positions, 3))
    geometry.setAttribute('normal', new BufferAttribute(mesh.normals, 3))
    if (mesh.colors) geometry.setAttribute('color', new BufferAttribute(mesh.colors, 3))
    if (mesh.uvs) geometry.setAttribute('uv', new BufferAttribute(mesh.uvs, 2))
    geometry.setIndex(new BufferAttribute(mesh.indices, 1))
    const object = new Mesh(geometry, materials.get(key))
    object.name = key
    object.receiveShadow = key !== 'water'
    object.castShadow = !RECEIVES_ONLY.has(key) && key !== 'water'
    group.add(object)
  }
  return group
}

/** Frees the chunk's geometry; materials and textures are shared and owned by the engine. */
export function disposeChunkObject(group: Group): void {
  group.removeFromParent()
  group.traverse((o) => {
    if (o instanceof Mesh) o.geometry.dispose()
  })
}
