import type { DataTexture, Material } from 'three'
import type { ChunkLayout } from '../../layout'
import type { MeshArrays } from '../../meshArrays'
import type { RoadPath } from '../../roadPath'
import type { SkyLook } from './sky'
import type { MakeCanvas, ModernTextures } from './textures'

/** One mesh of a chunk and how to draw it. `key` names the Mesh in the scene. */
export interface SceneryLayer {
  key: string
  mesh: MeshArrays
  /** A key into the theme's materials (or the engine's). */
  material: string
  /** A material key; adds a back-face outline mesh. */
  outline?: string
  castShadow: boolean
  /** A material key for the shadow pass, when the vertex shader moves vertices (so the shadow moves with them). */
  depthMaterial?: string
  receiveShadow: boolean
  /** The geometry attribute `mesh.facade` is written to (a facade id, or a bob phase and amplitude for the vertex shader). */
  vertexAttribute: string
  /** Extra per-vertex attributes for the theme's own shaders (name -> data). */
  extraAttributes?: Record<string, { itemSize: number; array: Float32Array }>
  /** false when a shader moves vertices outside the bounds of the geometry as built. Default true. */
  frustumCulled?: boolean
}

export interface ThemeMaterialsContext {
  gradientMap: DataTexture
  textures: ModernTextures
  /** For textures of the theme's own; it owns and disposes them. */
  makeCanvas: MakeCanvas
  anisotropy: number
}

/** The materials a theme needs, and what it animates each frame. The engine disposes the materials. */
export interface ThemeMaterials {
  materials: Readonly<Record<string, Material>>
  /** Called once per frame with the frame clock. Mutates uniforms only: allocates nothing. */
  update(timeS: number): void
  /** Frees what the theme made besides the materials (its own textures). */
  dispose?(): void
}

/** What a Modern theme module supplies. The engine keeps the renderer, lighting, rider, base textures and chunk plumbing. */
export interface ModernTheme {
  id: string
  /** Sky colours, distant layers (the skyline) and fog colour (the sky's horizon). */
  sky: SkyLook
  fogNear: number
  fogFar: number
  buildLayout(path: RoadPath, chunkIndex: number, seed: number): ChunkLayout
  /** The meshes of one chunk. Deterministic per path, layout and seed; nothing inside the road. */
  buildScenery(path: RoadPath, layout: ChunkLayout, seed: number): SceneryLayer[]
  createMaterials(ctx: ThemeMaterialsContext): ThemeMaterials
}
