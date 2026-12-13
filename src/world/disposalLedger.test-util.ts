import type { BufferGeometry, Material, Object3D } from 'three'

/** Counts 'dispose' events on geometries and materials. Call observe() after every update/frame in a test. */
export function createDisposalLedger() {
  const geometries = new Set<BufferGeometry>()
  const materials = new Set<Material>()
  const disposedGeometries = new Set<BufferGeometry>()
  const disposedMaterials = new Set<Material>()
  let geometryEvents = 0
  let materialEvents = 0

  function watchGeometry(g: BufferGeometry): void {
    if (geometries.has(g)) return
    geometries.add(g)
    g.addEventListener('dispose', () => {
      disposedGeometries.add(g)
      geometryEvents++
    })
  }

  function watchMaterial(m: Material): void {
    if (materials.has(m)) return
    materials.add(m)
    m.addEventListener('dispose', () => {
      disposedMaterials.add(m)
      materialEvents++
    })
  }

  return {
    observe(root: Object3D): void {
      root.traverse((obj) => {
        const mesh = obj as Object3D & { geometry?: BufferGeometry; material?: Material | Material[] }
        if (mesh.geometry) watchGeometry(mesh.geometry)
        if (Array.isArray(mesh.material)) mesh.material.forEach(watchMaterial)
        else if (mesh.material) watchMaterial(mesh.material)
      })
    },
    get geometriesSeen() {
      return geometries.size
    },
    get materialsSeen() {
      return materials.size
    },
    geometriesDisposed: () => disposedGeometries.size,
    geometryDisposeEvents: () => geometryEvents,
    materialsDisposed: () => disposedMaterials.size,
    materialDisposeEvents: () => materialEvents,
    undisposedGeometries: () => geometries.size - disposedGeometries.size,
  }
}
