import type { Route } from '../route/types'
import type { RideSnapshot } from '../ride/rideSession'
import { initChaseCamera, makeChaseCameraStep, stepChaseCamera } from './chaseCamera'
import { chunkNeighbours } from './chunkNeighbours'
import { ChunkWindow } from './chunkWindow'
import { resolveThemeId, type EngineInfo, type EngineStatus, type RenderEngine, type WorldDescription } from './engine'
import { createFrameState, type FrameState } from './frameState'
import { browserLoopEnv, FrameLoop, type LoopEnv } from './frameLoop'
import { FrameStatsMeter, type FrameStats } from './frameStats'
import { RiderMotion, type Pace } from './motion'
import { RiderPose, type RiderPoseInput } from './riderPose'
import { MAX_REACH_M } from './reach'
import { routeSeed } from './rng'
import { buildRoadPath, roadAt, roadSourceFromRoute, type RoadNode, type RoadPath } from './roadPath'
import type { WorldSource } from './worldSource'

export type WorldStatus = 'loading' | 'running' | 'context-lost' | 'error'

export interface WorldCoreOptions {
  container: HTMLElement
  source: WorldSource
  /** The engine to start with. */
  engine: EngineInfo
  /** The engine's theme to start with; unknown or missing gives the engine's default. */
  themeId?: string
  /** The user's remembered theme for an engine (undefined: none); used when the fallback has to start. */
  themeFor?(engineId: string): string | undefined
  /** Used once if `engine` cannot load, start or draw. */
  fallback: EngineInfo
  loopEnv?: LoopEnv
  now?: () => number
  onStatus?(s: WorldStatus): void
  /** The engine that is now drawing (null: none), and whether it is the fallback. */
  onEngine?(runningId: string | null, fellBack: boolean): void
  /** Frame rate and worst frame over the last 3 s, at most once per second while an engine is drawing. */
  onStats?(s: FrameStats): void
}

export interface WorldCoreHandle {
  /** The same route object again is a no-op; null clears the world. */
  setRoute(route: Route | null): void
  /** The same engine with the same (resolved) theme as the current choice is a no-op. Ride state is never touched. */
  setEngine(engine: EngineInfo, themeId?: string): void
  /** Idempotent. */
  dispose(): void
  readonly stats: { frames: number; liveChunks: number; engineId: string | null }
}

const MAX_PIXEL_RATIO = 2
const finiteOr = (v: number, fallback: number) => (Number.isFinite(v) ? v : fallback)
const pixelRatio = () => Math.min(globalThis.devicePixelRatio || 1, MAX_PIXEL_RATIO)

export function createWorldCore(opts: WorldCoreOptions): WorldCoreHandle {
  const { container, source, fallback, onStatus, onEngine, onStats } = opts
  const now = opts.now ?? (() => performance.now())

  // --- ride state, owned here and untouched by engine swaps ---
  let route: Route | null = null
  let path: RoadPath | null = null
  let world: WorldDescription | null = null
  let motion: RiderMotion | null = null
  let chunkWin: ChunkWindow | null = null
  let cameraReady = false
  const riderPose = new RiderPose()
  // reused every frame so the frame path allocates nothing of its own
  const frameState: FrameState = createFrameState()
  const cameraStep = makeChaseCameraStep()
  const node: RoadNode = { distanceM: 0, x: 0, y: 0, z: 0, headingRad: 0, curvature: 0, gradePct: 0, reachRightM: MAX_REACH_M, reachLeftM: MAX_REACH_M }
  const pace: Pace = { distanceM: 0, speedMs: 0, atMs: 0 }
  const poseInput: RiderPoseInput = { gradePct: 0, curvaturePerM: 0, speedMs: 0, cadenceRpm: null, dtS: 0 }
  let latest: { snapshot: RideSnapshot; atMs: number } = { snapshot: source.getSnapshot(), atMs: now() }
  let resync = true
  let frames = 0
  let disposed = false
  const meter = new FrameStatsMeter()
  let sinceStatsS = 0

  // --- engine state ---
  /** The engine and theme the app asked for (what setEngine compares against). */
  let chosen: EngineInfo = opts.engine
  let chosenThemeId = resolveThemeId(opts.engine, opts.themeId)
  /** The engine and theme that are mounted or being mounted, and whether it is the fallback. */
  let mountedInfo: EngineInfo | null = null
  let mountedThemeId = ''
  let mountedIsFallback = false
  /** Receives calls; null while loading, after context loss, or after a failure. */
  let engine: RenderEngine | null = null
  /** The engine instance, even when it is not receiving calls (context lost), so it can be disposed. */
  let instance: RenderEngine | null = null
  let generation = 0
  let widthPx = 1
  let heightPx = 1

  const setStatus = (s: WorldStatus) => onStatus?.(s)

  function disposeInstance(): void {
    const old = instance
    instance = null
    engine = null
    try {
      old?.dispose()
    } catch {
      // a broken engine must not stop the swap
    }
  }

  /** The chosen engine failed to load, start or draw: use the fallback once, else give up. */
  function fail(info: EngineInfo): void {
    if (info.id !== fallback.id) {
      void mount(fallback, resolveThemeId(fallback, opts.themeFor?.(fallback.id)), true)
    } else {
      generation++ // anything still being created or loaded is now stale
      disposeInstance()
      mountedInfo = null
      onEngine?.(null, false)
      setStatus('error')
    }
  }

  /** An engine call outside render() threw: treat it like any other failure of the running engine. */
  function engineFailed(): void {
    if (mountedInfo) fail(mountedInfo)
  }

  async function mount(info: EngineInfo, themeId: string, isFallback: boolean): Promise<void> {
    const gen = ++generation
    disposeInstance()
    mountedInfo = null
    onEngine?.(null, false) // whatever was reported before no longer holds while this one loads
    meter.reset() // the numbers belong to one engine
    sinceStatsS = 0
    setStatus('loading')
    let created: RenderEngine
    let lostDuringCreate = false
    try {
      const module = await info.load()
      if (gen !== generation) return // superseded while loading: nothing was created
      mountedInfo = info
      mountedThemeId = themeId
      mountedIsFallback = isFallback
      created = module.createEngine({
        container,
        themeId,
        onStatus: (s) => {
          if (s === 'context-lost' && gen === generation) lostDuringCreate = true
          onEngineStatus(gen, s)
        },
      })
    } catch {
      if (gen === generation) fail(info)
      return
    }
    if (gen !== generation) {
      // superseded while it was being created (it reported a status, or the app moved on): never keep it
      try {
        created.dispose()
      } catch {
        // already broken
      }
      return
    }
    instance = created
    try {
      created.resize(widthPx, heightPx, pixelRatio())
      created.setWorld(world)
      if (path && chunkWin && world) {
        // full replay: a swap or a restore must not leave gaps
        for (const index of chunkWin.live) created.addChunk(index)
      }
    } catch {
      fail(info)
      return
    }
    if (lostDuringCreate) return // its context is already gone: wait for 'context-restored'
    engine = created
    onEngine?.(info.id, isFallback)
    setStatus('running')
  }

  function onEngineStatus(gen: number, s: EngineStatus): void {
    if (gen !== generation || disposed || !mountedInfo) return
    if (s === 'context-lost') {
      engine = null
      setStatus('context-lost')
    } else if (s === 'context-restored') {
      void mount(mountedInfo, mountedThemeId, mountedIsFallback)
    } else {
      fail(mountedInfo)
    }
  }

  // --- size ---
  const resize = () => {
    widthPx = Math.max(1, container.clientWidth)
    heightPx = Math.max(1, container.clientHeight)
    try {
      engine?.resize(widthPx, heightPx, pixelRatio())
    } catch {
      engineFailed()
    }
  }
  resize()
  let observer: ResizeObserver | null = null
  if (typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver(resize)
    observer.observe(container)
  } else {
    globalThis.addEventListener('resize', resize)
  }

  const unsubscribe = source.subscribe(() => {
    latest = { snapshot: source.getSnapshot(), atMs: now() }
  })

  function stepWindow(distanceM: number, maxAdds: number): void {
    if (!chunkWin || !path) return
    // With no engine to deliver to, still advance the window (unlimited adds) so a later mount replays a complete one.
    const step = chunkWin.step(distanceM, engine ? maxAdds : Infinity)
    if (!engine) return
    try {
      for (const index of step.remove) engine.removeChunk(index)
      for (const index of step.add) engine.addChunk(index)
    } catch {
      // the window is the truth: the replacement engine gets a full replay from it
      engineFailed()
    }
  }

  function frame(dtS: number): void {
    // The loop gives the first frame after a (re)start dt 0: jump to the latest snapshot, don't glide.
    const restart = resync || dtS === 0
    resync = false
    const f = frameState
    f.dtS = dtS
    f.timeS += dtS
    f.status = latest.snapshot.status
    f.rider.visible = path !== null
    if (path && motion) {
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
      poseInput.gradePct = node.gradePct
      poseInput.curvaturePerM = node.curvature
      poseInput.speedMs = pace.speedMs
      poseInput.cadenceRpm = source.getCadenceRpm()
      poseInput.dtS = dtS
      riderPose.update(poseInput)
      if (jumped || !cameraReady) {
        const init = initChaseCamera(node)
        cameraStep.state.yawRad = init.yawRad
        cameraStep.state.baseY = init.baseY
        cameraReady = true
      }
      stepChaseCamera(cameraStep.state, node, dtS, cameraStep)
      const r = f.rider
      r.x = node.x
      r.y = node.y
      r.z = node.z
      r.headingRad = node.headingRad
      r.pitchRad = riderPose.pitchRad
      r.leanRad = riderPose.leanRad
      r.crankRad = riderPose.crankRad
      r.wheelRad = riderPose.wheelRad
      r.speedMs = pace.speedMs
      r.gradePct = node.gradePct
      r.curvaturePerM = node.curvature
      const { position, lookAt } = cameraStep.view
      const c = f.camera
      c.x = position.x
      c.y = position.y
      c.z = position.z
      c.lookX = lookAt.x
      c.lookY = lookAt.y
      c.lookZ = lookAt.z
      stepWindow(d, 1) // one chunk per frame, even after a jump; only setRoute's first fill is unlimited
    }
    frames++
    if (engine) {
      try {
        engine.render(f)
      } catch {
        engineFailed()
      }
      if (engine && onStats) {
        meter.add(dtS)
        sinceStatsS += dtS
        if (sinceStatsS >= 1) {
          sinceStatsS = 0
          onStats(meter.read(mountedInfo?.id ?? null))
        }
      }
    }
  }

  const loop = new FrameLoop((dtS) => {
    try {
      frame(dtS)
    } catch {
      loop.stop()
      setStatus('error')
    }
  }, opts.loopEnv ?? browserLoopEnv)

  function clearRoute(): void {
    try {
      engine?.setWorld(null)
    } catch {
      engineFailed()
    }
    chunkWin?.clear()
    chunkWin = null
    path = null
    world = null
    motion = null
    cameraReady = false
    frameState.rider.visible = false
  }

  loop.start()
  void mount(chosen, chosenThemeId, false)

  return {
    setRoute(next) {
      if (disposed || next === route) return
      route = next
      clearRoute()
      latest = { snapshot: source.getSnapshot(), atMs: now() }
      if (!next) return
      path = buildRoadPath(roadSourceFromRoute(next))
      world = { path, seed: routeSeed(next) }
      chunkWin = new ChunkWindow(path.lengthM, chunkNeighbours(path))
      motion = new RiderMotion(path.lengthM)
      motion.reset(0)
      // the rider's smoothed pose deliberately carries over to the next route (as in M3; keeps 90s parity)
      cameraReady = false
      resync = true
      try {
        engine?.setWorld(world)
      } catch {
        engineFailed()
      }
      stepWindow(0, Infinity) // the first fill is unlimited
    },
    setEngine(next, themeId) {
      const nextThemeId = resolveThemeId(next, themeId)
      if (disposed || (next.id === chosen.id && nextThemeId === chosenThemeId)) return
      chosen = next
      chosenThemeId = nextThemeId
      if (engine && mountedInfo && mountedInfo.id === next.id && mountedThemeId === nextThemeId) {
        // already running (as the fallback): no remount, it is simply the chosen engine now
        mountedInfo = next
        mountedIsFallback = false
        onEngine?.(next.id, false)
        return
      }
      void mount(next, nextThemeId, false)
    },
    dispose() {
      if (disposed) return
      disposed = true
      generation++
      loop.dispose()
      unsubscribe()
      if (observer) observer.disconnect()
      else globalThis.removeEventListener('resize', resize)
      disposeInstance()
    },
    get stats() {
      return { frames, liveChunks: chunkWin ? chunkWin.live.size : 0, engineId: engine && mountedInfo ? mountedInfo.id : null }
    },
  }
}
