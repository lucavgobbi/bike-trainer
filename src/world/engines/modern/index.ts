import {
  Color, Fog, Group, NoToneMapping, PCFShadowMap, PerspectiveCamera, Scene, WebGLRenderer,
  type Camera, type ShadowMapType, type ToneMapping,
} from 'three'
import type { EngineCreateOptions, RenderEngine, WorldDescription } from '../../engine'
import type { FrameState } from '../../frameState'
import { buildChunkObject, disposeChunkObject } from './chunkObject'
import { createLighting, type Lighting } from './lighting'
import { ModernMaterials } from './materials'
import { ModernRider } from './rider'
import { createSky, type Sky } from './sky'
import { DEFAULT_MODERN_THEME, MODERN_THEMES } from './themes'
import { createTextures, defaultMakeCanvas, type MakeCanvas, type ModernTextures } from './textures'

export interface RendererLike {
  domElement: HTMLCanvasElement
  shadowMap: { enabled: boolean; type: ShadowMapType }
  toneMapping: ToneMapping
  capabilities: { getMaxAnisotropy(): number }
  setPixelRatio(n: number): void
  setSize(width: number, height: number, updateStyle?: boolean): void
  render(scene: Scene, camera: Camera): void
  dispose(): void
  forceContextLoss?(): void
}

export interface ModernOptions extends EngineCreateOptions {
  /** For tests; the default is a WebGLRenderer, which throws when there is no context. */
  createRenderer?: () => RendererLike
  /** For tests: jsdom has no 2D canvas context. */
  makeCanvas?: MakeCanvas
}

/** The textures are generic surfaces, so one fixed seed keeps them identical across routes. */
export const TEXTURE_SEED = 20261213

const defaultRenderer = (): RendererLike => new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })

interface Made {
  textures?: ModernTextures
  materials?: ModernMaterials
  sky?: Sky
  lighting?: Lighting
  rider?: ModernRider
}

/** "Modern": toon shading, a gradient sky, soft shadows and generated textures. */
export function createEngine(opts: ModernOptions): RenderEngine {
  const renderer = (opts.createRenderer ?? defaultRenderer)() // throws if there is no context
  const canvas = renderer.domElement
  const made: Made = {}
  try {
    return buildEngine(opts, renderer, made)
  } catch (err) {
    // A leaked context would count against the browser's cap while the core retries with the fallback.
    made.rider?.dispose()
    made.lighting?.dispose()
    made.sky?.dispose()
    made.materials?.dispose()
    made.textures?.dispose()
    renderer.forceContextLoss?.()
    renderer.dispose()
    canvas.remove()
    throw err
  }
}

function buildEngine(opts: ModernOptions, renderer: RendererLike, made: Made): RenderEngine {
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFShadowMap
  renderer.toneMapping = NoToneMapping

  const scene = new Scene()
  const theme = MODERN_THEMES[opts.themeId] ?? DEFAULT_MODERN_THEME
  scene.background = new Color(theme.sky.horizon)
  const camera = new PerspectiveCamera(60, 1, 0.5, 700)

  const textures = (made.textures = createTextures(
    TEXTURE_SEED,
    opts.makeCanvas ?? defaultMakeCanvas,
    Math.min(8, renderer.capabilities.getMaxAnisotropy()),
  ))
  const materials = (made.materials = new ModernMaterials(textures, theme, { makeCanvas: opts.makeCanvas ?? defaultMakeCanvas, anisotropy: Math.min(8, renderer.capabilities.getMaxAnisotropy()) }))
  const sky = (made.sky = createSky(theme.sky))
  scene.add(sky.mesh)
  const lighting = (made.lighting = createLighting(scene))
  const rider = (made.rider = new ModernRider(materials))
  scene.add(rider.object)

  const canvas = renderer.domElement
  opts.container.appendChild(canvas)
  const onLost = (e: Event) => {
    e.preventDefault()
    opts.onStatus('context-lost')
  }
  const onRestored = () => opts.onStatus('context-restored')
  canvas.addEventListener('webglcontextlost', onLost)
  canvas.addEventListener('webglcontextrestored', onRestored)

  let world: WorldDescription | null = null
  const chunks = new Map<number, Group>()
  let disposed = false

  function removeChunk(index: number): void {
    const group = chunks.get(index)
    if (!group) return
    disposeChunkObject(group)
    chunks.delete(index)
  }
  function removeAllChunks(): void {
    for (const index of [...chunks.keys()]) removeChunk(index)
  }

  return {
    setWorld(next) {
      removeAllChunks()
      world = next
      scene.fog = next ? new Fog(theme.sky.horizon, theme.fogNear, theme.fogFar) : null
    },
    addChunk(index: number) {
      if (!world || chunks.has(index)) return
      const layout = theme.buildLayout(world.path, index, world.seed)
      const group = buildChunkObject(theme.buildScenery(world.path, layout, world.seed), materials)
      group.name = `chunk-${index}`
      scene.add(group)
      chunks.set(index, group)
    },
    removeChunk,
    render(frame: Readonly<FrameState>) {
      const r = frame.rider
      rider.object.visible = r.visible
      if (r.visible) rider.update(r)
      materials.update(frame.timeS)
      const c = frame.camera
      if (camera.fov !== c.fovDeg) {
        camera.fov = c.fovDeg
        camera.updateProjectionMatrix()
      }
      camera.position.set(c.x, c.y, c.z)
      camera.lookAt(c.lookX, c.lookY, c.lookZ)
      sky.follow(c.x, c.y, c.z, frame.timeS)
      // with no rider yet (or none at all) the shadow box follows what the camera looks at
      if (r.visible) lighting.follow(r.x, r.y, r.z)
      else lighting.follow(c.lookX, c.lookY, c.lookZ)
      renderer.render(scene, camera)
    },
    resize(widthPx, heightPx, pixelRatio) {
      renderer.setPixelRatio(pixelRatio)
      renderer.setSize(widthPx, heightPx, false)
      camera.aspect = widthPx / heightPx
      camera.updateProjectionMatrix()
    },
    dispose() {
      if (disposed) return
      disposed = true
      canvas.removeEventListener('webglcontextlost', onLost)
      canvas.removeEventListener('webglcontextrestored', onRestored)
      removeAllChunks()
      rider.dispose()
      lighting.dispose()
      sky.dispose()
      scene.remove(sky.mesh)
      materials.dispose()
      textures.dispose()
      renderer.forceContextLoss?.()
      renderer.dispose()
      canvas.remove()
    },
  }
}
