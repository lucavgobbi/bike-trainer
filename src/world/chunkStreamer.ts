import { BufferAttribute, BufferGeometry, Group, Mesh, type Object3D } from 'three'
import { diffChunks, wantedChunks } from './chunks'
import type { RoadPath } from './roadPath'
import { layoutToLayers, type ChunkLayer } from './engines/retro90s/chunkMeshes'
import type { Theme } from './theme'
import type { WorldMaterials } from './worldMaterials'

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

export interface StreamerStats {
  built: number
  disposed: number
  live: number
}

function disposeChunk(group: Group): void {
  group.removeFromParent()
  group.traverse((o) => {
    if (o instanceof Mesh) o.geometry.dispose() // materials are shared; WorldMaterials owns them
  })
}

/** Builds and disposes road chunks around the rider. */
export class ChunkStreamer {
  private readonly parent: Object3D
  private readonly path: RoadPath
  private readonly theme: Theme
  private readonly seed: number
  private readonly materials: WorldMaterials
  private readonly chunks = new Map<number, Group>()
  private built = 0
  private disposed = 0

  constructor(parent: Object3D, path: RoadPath, theme: Theme, seed: number, materials: WorldMaterials) {
    this.parent = parent
    this.path = path
    this.theme = theme
    this.seed = seed
    this.materials = materials
  }

  update(distanceM: number, maxBuilds: number = Infinity): void {
    const diff = diffChunks(this.chunks.keys(), wantedChunks(distanceM, this.path.lengthM))
    for (const index of diff.dispose) this.disposeIndex(index)
    for (const index of diff.build.slice(0, Math.max(0, maxBuilds))) {
      const group = buildChunkObject(layoutToLayers(this.path, this.theme.buildLayout(this.path, index, this.seed), this.theme), this.materials)
      group.name = `chunk-${index}`
      this.parent.add(group)
      this.chunks.set(index, group)
      this.built++
    }
  }

  get stats(): StreamerStats {
    return { built: this.built, disposed: this.disposed, live: this.chunks.size }
  }

  get liveChunks(): number[] {
    return [...this.chunks.keys()].sort((a, b) => a - b)
  }

  dispose(): void {
    for (const index of [...this.chunks.keys()]) this.disposeIndex(index)
  }

  private disposeIndex(index: number): void {
    const group = this.chunks.get(index)
    if (!group) return
    disposeChunk(group)
    this.chunks.delete(index)
    this.disposed++
  }
}
