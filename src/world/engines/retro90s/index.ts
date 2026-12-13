import {
  Color, DirectionalLight, Fog, Group, HemisphereLight, PerspectiveCamera, Scene, WebGLRenderer, type Camera,
} from 'three'
import type { EngineCreateOptions, RenderEngine, WorldDescription } from '../../engine'
import type { FrameState } from '../../frameState'
import { Avatar, type AvatarPose } from './avatar'
import { layoutToLayers, RETRO_MATERIALS } from './chunkMeshes'
import { buildChunkObject, disposeChunkObject } from './chunkObject'
import { WorldMaterials } from './materials'
import { RETRO_COLORS } from './palette'
import { DEFAULT_RETRO_THEME, RETRO_THEMES } from './themes'

export interface RendererLike {
  domElement: HTMLCanvasElement
  setPixelRatio(n: number): void
  setSize(width: number, height: number, updateStyle?: boolean): void
  render(scene: Scene, camera: Camera): void
  dispose(): void
  forceContextLoss?(): void
}

export interface Retro90sOptions extends EngineCreateOptions {
  /** For tests; the default is a WebGLRenderer, which throws when there is no context. */
  createRenderer?: () => RendererLike
}

const defaultRenderer = (): RendererLike =>
  new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })

/** "90s games": flat Lambert colours, vertex-coloured boxes, fog and a low-poly rider. */
export function createEngine(opts: Retro90sOptions): RenderEngine {
  const renderer = (opts.createRenderer ?? defaultRenderer)() // throws if there is no context
  const canvas = renderer.domElement
  const made: { materials?: WorldMaterials; avatar?: Avatar } = {}
  try {
    return buildEngine(opts, renderer, made)
  } catch (err) {
    // The core retries (fallback, restore); a leaked context would count against the browser's cap.
    made.avatar?.dispose()
    made.materials?.dispose()
    renderer.forceContextLoss?.()
    renderer.dispose()
    canvas.remove()
    throw err
  }
}

function buildEngine(
  opts: Retro90sOptions,
  renderer: RendererLike,
  made: { materials?: WorldMaterials; avatar?: Avatar },
): RenderEngine {

  const scene = new Scene()
  scene.background = new Color(RETRO_COLORS.sky)
  scene.add(new HemisphereLight(0xffffff, 0x6f8f5e, 1.1))
  const sun = new DirectionalLight(0xffffff, 1.4)
  sun.position.set(-60, 120, 40)
  scene.add(sun)
  const camera = new PerspectiveCamera(60, 1, 0.5, 700)

  const materials = new WorldMaterials(RETRO_MATERIALS)
  const avatar = new Avatar()
  made.materials = materials
  made.avatar = avatar
  avatar.object.visible = false
  scene.add(avatar.object)

  const canvas = renderer.domElement
  opts.container.appendChild(canvas)
  const onLost = (e: Event) => {
    e.preventDefault()
    opts.onStatus('context-lost')
  }
  const onRestored = () => opts.onStatus('context-restored')
  canvas.addEventListener('webglcontextlost', onLost)
  canvas.addEventListener('webglcontextrestored', onRestored)

  const theme = RETRO_THEMES[opts.themeId] ?? DEFAULT_RETRO_THEME
  let world: WorldDescription | null = null
  const chunks = new Map<number, Group>()
  const avatarPose: AvatarPose = { x: 0, y: 0, z: 0, headingRad: 0, pitchRad: 0, leanRad: 0, crankRad: 0, wheelRad: 0 }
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
      if (next) {
        scene.background = new Color(theme.palette.sky)
        scene.fog = new Fog(theme.palette.fog, theme.fogNear, theme.fogFar)
      }
    },
    addChunk(index: number) {
      if (!world || chunks.has(index)) return
      const layout = theme.buildLayout(world.path, index, world.seed)
      const group = buildChunkObject(layoutToLayers(world.path, layout, theme), materials)
      group.name = `chunk-${index}`
      scene.add(group)
      chunks.set(index, group)
    },
    removeChunk,
    render(frame: Readonly<FrameState>) {
      const r = frame.rider
      avatar.object.visible = r.visible
      if (r.visible) {
        avatarPose.x = r.x
        avatarPose.y = r.y
        avatarPose.z = r.z
        avatarPose.headingRad = r.headingRad
        avatarPose.pitchRad = r.pitchRad
        avatarPose.leanRad = r.leanRad
        avatarPose.crankRad = r.crankRad
        avatarPose.wheelRad = r.wheelRad
        avatar.update(avatarPose)
      }
      const c = frame.camera
      if (camera.fov !== c.fovDeg) {
        camera.fov = c.fovDeg
        camera.updateProjectionMatrix()
      }
      camera.position.set(c.x, c.y, c.z)
      camera.lookAt(c.lookX, c.lookY, c.lookZ)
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
      scene.remove(avatar.object)
      avatar.dispose()
      materials.dispose()
      renderer.forceContextLoss?.()
      renderer.dispose()
      canvas.remove()
    },
  }
}
