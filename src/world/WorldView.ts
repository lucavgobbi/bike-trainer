import {
  Color, DirectionalLight, Fog, HemisphereLight, PerspectiveCamera, Scene, WebGLRenderer, type Camera,
} from 'three'
import type { Route } from '../route/types'
import { Avatar, type AvatarPose } from './avatar'
import { initChaseCamera, makeChaseCameraStep, stepChaseCamera } from './chaseCamera'
import { ChunkStreamer, type StreamerStats } from './chunkStreamer'
import { browserLoopEnv, FrameLoop, type LoopEnv } from './frameLoop'
import { RiderMotion, type Pace } from './motion'
import { RiderPose, type RiderPoseInput } from './riderPose'
import { routeSeed } from './rng'
import { buildRoadPath, roadAt, roadSourceFromRoute, type RoadNode, type RoadPath } from './roadPath'
import { RETRO_MATERIALS } from './engines/retro90s/chunkMeshes'
import type { Theme } from './theme'
import { waterfront } from './waterfront'
import { WorldMaterials } from './worldMaterials'
import type { WorldSource, WorldStatus } from './worldSource'
import type { RideSnapshot } from '../ride/rideSession'

export interface RendererLike {
  domElement: HTMLCanvasElement
  setPixelRatio(n: number): void
  setSize(width: number, height: number, updateStyle?: boolean): void
  render(scene: Scene, camera: Camera): void
  dispose(): void
  forceContextLoss?(): void
}

export interface WorldViewOptions {
  container: HTMLElement
  source: WorldSource
  theme?: Theme
  createRenderer?: () => RendererLike
  loopEnv?: LoopEnv
  now?: () => number
  onStatus?(s: WorldStatus): void
}

export interface WorldViewHandle {
  /** The same route object again is a no-op; null clears the world. */
  setRoute(route: Route | null): void
  /** Idempotent. */
  dispose(): void
  readonly stats: { frames: number; chunks: StreamerStats | null }
}

const MAX_PIXEL_RATIO = 2

const defaultRenderer = (): RendererLike =>
  new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })

const finiteOr = (v: number, fallback: number) => (Number.isFinite(v) ? v : fallback)

export function createWorldView(opts: WorldViewOptions): WorldViewHandle {
  const { container, source, onStatus } = opts
  const theme = opts.theme ?? waterfront
  const now = opts.now ?? (() => performance.now())
  const renderer = (opts.createRenderer ?? defaultRenderer)() // throws if there is no context: the UI shows the fallback

  const scene = new Scene()
  scene.background = new Color(theme.palette.sky)
  scene.fog = new Fog(theme.palette.fog, theme.fogNear, theme.fogFar)
  scene.add(new HemisphereLight(0xffffff, 0x6f8f5e, 1.1))
  const sun = new DirectionalLight(0xffffff, 1.4)
  sun.position.set(-60, 120, 40)
  scene.add(sun)
  const camera = new PerspectiveCamera(60, 1, 0.5, 700)

  const materials = new WorldMaterials(RETRO_MATERIALS)
  const avatar = new Avatar()
  avatar.object.visible = false
  scene.add(avatar.object)

  renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, MAX_PIXEL_RATIO))
  container.appendChild(renderer.domElement)

  let route: Route | null = null
  let path: RoadPath | null = null
  let streamer: ChunkStreamer | null = null
  let motion: RiderMotion | null = null
  let cameraReady = false
  // reused every frame so the frame path allocates nothing of its own
  const cameraStep = makeChaseCameraStep()
  const node: RoadNode = { distanceM: 0, x: 0, y: 0, z: 0, headingRad: 0, curvature: 0, gradePct: 0 }
  const pace: Pace = { distanceM: 0, speedMs: 0, atMs: 0 }
  const riderPose = new RiderPose()
  const poseInput: RiderPoseInput = { gradePct: 0, curvaturePerM: 0, speedMs: 0, cadenceRpm: null, dtS: 0 }
  const avatarPose: AvatarPose = {
    x: 0, y: 0, z: 0, headingRad: 0, pitchRad: 0, leanRad: 0, crankRad: 0, wheelRad: 0,
  }
  let latest: { snapshot: RideSnapshot; atMs: number } = { snapshot: source.getSnapshot(), atMs: now() }
  let resync = true
  let frames = 0
  let failed = false
  let disposed = false

  const resize = () => {
    const w = Math.max(1, container.clientWidth)
    const h = Math.max(1, container.clientHeight)
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
  }
  resize()
  let observer: ResizeObserver | null = null
  if (typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver(resize)
    observer.observe(container)
  } else {
    window.addEventListener('resize', resize)
  }

  const unsubscribe = source.subscribe(() => {
    latest = { snapshot: source.getSnapshot(), atMs: now() }
  })

  function frame(dtS: number): void {
    // The loop gives the first frame after a (re)start dt 0: jump to the latest snapshot, don't glide.
    const restart = resync || dtS === 0
    resync = false
    if (path && motion && streamer) {
      const snap = latest.snapshot
      const riding = snap.status === 'riding'
      pace.distanceM = finiteOr(snap.distanceM, motion.distanceM)
      pace.speedMs = riding && Number.isFinite(snap.speedMs) ? Math.max(snap.speedMs, 0) : 0
      pace.atMs = latest.atMs
      let d: number
      let jumped = restart
      if (restart) {
        motion.reset(pace.distanceM)
        d = motion.distanceM
      } else {
        d = motion.update(pace, now(), dtS)
        jumped = motion.justReset
      }
      roadAt(path, d, node)
      streamer.update(d, 1) // one chunk per frame, even after a jump; only setRoute's first fill is unlimited
      poseInput.gradePct = node.gradePct
      poseInput.curvaturePerM = node.curvature
      poseInput.speedMs = pace.speedMs
      poseInput.cadenceRpm = source.getCadenceRpm()
      poseInput.dtS = dtS
      riderPose.update(poseInput)
      avatarPose.x = node.x
      avatarPose.y = node.y
      avatarPose.z = node.z
      avatarPose.headingRad = node.headingRad
      avatarPose.pitchRad = riderPose.pitchRad
      avatarPose.leanRad = riderPose.leanRad
      avatarPose.crankRad = riderPose.crankRad
      avatarPose.wheelRad = riderPose.wheelRad
      avatar.update(avatarPose)
      if (jumped || !cameraReady) {
        const init = initChaseCamera(node)
        cameraStep.state.yawRad = init.yawRad
        cameraStep.state.baseY = init.baseY
        cameraReady = true
      }
      stepChaseCamera(cameraStep.state, node, dtS, cameraStep)
      const { position, lookAt } = cameraStep.view
      camera.position.set(position.x, position.y, position.z)
      camera.lookAt(lookAt.x, lookAt.y, lookAt.z)
    }
    renderer.render(scene, camera)
    frames++
  }

  const loop = new FrameLoop((dtS) => {
    try {
      frame(dtS)
    } catch {
      failed = true
      loop.stop()
      onStatus?.('error')
    }
  }, opts.loopEnv ?? browserLoopEnv)

  const canvas = renderer.domElement
  const onLost = (e: Event) => {
    e.preventDefault()
    loop.stop()
    onStatus?.('context-lost')
  }
  const onRestored = () => {
    if (failed) return
    resync = true
    loop.start()
    onStatus?.('running')
  }
  canvas.addEventListener('webglcontextlost', onLost)
  canvas.addEventListener('webglcontextrestored', onRestored)

  function clearRoute(): void {
    streamer?.dispose()
    streamer = null
    path = null
    motion = null
    cameraReady = false
    avatar.object.visible = false
  }

  loop.start()

  return {
    setRoute(next) {
      if (disposed || next === route) return
      route = next
      clearRoute()
      latest = { snapshot: source.getSnapshot(), atMs: now() }
      if (!next) return
      path = buildRoadPath(roadSourceFromRoute(next))
      streamer = new ChunkStreamer(scene, path, theme, routeSeed(next), materials)
      streamer.update(0)
      motion = new RiderMotion(path.lengthM)
      motion.reset(0)
      cameraReady = false
      avatar.object.visible = true
      resync = true
    },
    dispose() {
      if (disposed) return
      disposed = true
      loop.dispose()
      unsubscribe()
      canvas.removeEventListener('webglcontextlost', onLost)
      canvas.removeEventListener('webglcontextrestored', onRestored)
      if (observer) observer.disconnect()
      else window.removeEventListener('resize', resize)
      clearRoute()
      scene.remove(avatar.object)
      avatar.dispose()
      materials.dispose()
      renderer.forceContextLoss?.()
      renderer.dispose()
      canvas.remove()
    },
    get stats() {
      return { frames, chunks: streamer ? streamer.stats : null }
    },
  }
}
