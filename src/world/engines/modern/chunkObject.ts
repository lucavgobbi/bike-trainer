import { BufferAttribute, BufferGeometry, Group, Mesh } from 'three'
import type { ModernMaterials } from './materials'
import { addOutline } from './outline'
import type { SceneryLayer } from './theme'

/** One Mesh per non-empty layer, named after the layer key; the layer says which shared material, outline and shadows it gets. */
export function buildChunkObject(layers: readonly SceneryLayer[], materials: ModernMaterials): Group {
  const group = new Group()
  group.name = 'chunk'
  for (const { key, mesh, material, outline, castShadow, depthMaterial, receiveShadow, vertexAttribute, extraAttributes, frustumCulled } of layers) {
    if (mesh.indices.length === 0) continue
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new BufferAttribute(mesh.positions, 3))
    geometry.setAttribute('normal', new BufferAttribute(mesh.normals, 3))
    if (mesh.colors) geometry.setAttribute('color', new BufferAttribute(mesh.colors, 3))
    if (mesh.uvs) geometry.setAttribute('uv', new BufferAttribute(mesh.uvs, 2))
    if (mesh.facade) geometry.setAttribute(vertexAttribute, new BufferAttribute(mesh.facade, 2))
    for (const [name, a] of Object.entries(extraAttributes ?? {})) geometry.setAttribute(name, new BufferAttribute(a.array, a.itemSize))
    geometry.setIndex(new BufferAttribute(mesh.indices, 1))
    if (mesh.primitives) geometry.userData.primitives = mesh.primitives // outline welding only inside one primitive
    const object = new Mesh(geometry, materials.get(material))
    object.name = key
    object.receiveShadow = receiveShadow
    object.castShadow = castShadow
    if (depthMaterial) object.customDepthMaterial = materials.get(depthMaterial)
    if (frustumCulled === false) object.frustumCulled = false
    if (outline) addOutline(object, materials.get(outline))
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
