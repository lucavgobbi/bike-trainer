import { BufferAttribute, BufferGeometry, Group, Mesh } from 'three'
import type { ChunkLayer } from './chunkMeshes'
import type { WorldMaterials } from './materials'

/** One Mesh per non-empty layer, named after the layer key, using the shared materials. */
export function buildChunkObject(layers: ChunkLayer[], materials: WorldMaterials): Group {
  const group = new Group()
  group.name = 'chunk'
  for (const { key, mesh } of layers) {
    if (mesh.indices.length === 0) continue
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new BufferAttribute(mesh.positions, 3))
    geometry.setAttribute('normal', new BufferAttribute(mesh.normals, 3))
    if (mesh.colors) geometry.setAttribute('color', new BufferAttribute(mesh.colors, 3))
    geometry.setIndex(new BufferAttribute(mesh.indices, 1))
    const object = new Mesh(geometry, materials.get(key))
    object.name = key
    group.add(object)
  }
  return group
}

/** Frees the chunk's geometry; materials are shared and owned by WorldMaterials. */
export function disposeChunkObject(group: Group): void {
  group.removeFromParent()
  group.traverse((o) => {
    if (o instanceof Mesh) o.geometry.dispose()
  })
}
