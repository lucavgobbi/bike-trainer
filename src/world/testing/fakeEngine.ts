import type { EngineCreateOptions, EngineInfo, EngineStatus, RenderEngine, WorldDescription } from '../engine'
import type { FrameState } from '../frameState'

export interface FakeEngineOptions {
  failLoad?: boolean
  failCreate?: boolean
  /** render() succeeds this many times, then throws. */
  failRenderAfter?: number
  /** addChunk() succeeds this many times, then throws. */
  failAddAfter?: number
  /** setWorld() succeeds this many times, then throws. */
  failSetWorldAfter?: number
  /** Reports this status synchronously from inside createEngine. */
  emitOnCreate?: EngineStatus
  /** load() waits until resolveLoad() is called. */
  loadDelay?: boolean
  /** Theme ids the fake offers (the first is the default). Default: 'classic' and 'alt'. */
  themes?: string[]
  /** Share one log between engines to see the order across a swap. */
  log?: string[]
}

export interface FakeEngine extends RenderEngine {
  readonly container: HTMLElement
  readonly canvas: HTMLCanvasElement
  /** The object render() received last: the core must hand over the same one every frame. */
  lastFrameRef: Readonly<FrameState> | null
  firstFrame: FrameState | null
  lastFrame: FrameState | null
  disposed: boolean
  emit(s: EngineStatus): void
}

export interface FakeEngineInfo extends EngineInfo {
  /** create, setWorld:<seed|null>, add:<i>, remove:<i>, render, resize, dispose */
  log: string[]
  engines: FakeEngine[]
  loads: number
  /** The themeId each created engine received, in creation order. */
  themeIds: string[]
  /** Resolves every pending load(). */
  resolveLoad(): void
  /** Engines created and not yet disposed. */
  liveEngines(): FakeEngine[]
}

const copyFrame = (f: Readonly<FrameState>): FrameState => structuredClone(f) as FrameState

export function fakeEngineInfo(id: string, opts: FakeEngineOptions = {}): FakeEngineInfo {
  const log = opts.log ?? []
  const pending: (() => void)[] = []
  const info: FakeEngineInfo = {
    id,
    name: id,
    description: `fake ${id}`,
    log,
    engines: [],
    loads: 0,
    themeIds: [],
    themes: (opts.themes ?? ['classic', 'alt']).map((themeId) => ({ id: themeId, name: themeId, description: `fake theme ${themeId}` })),
    defaultThemeId: (opts.themes ?? ['classic', 'alt'])[0],
    resolveLoad() {
      for (const r of pending.splice(0)) r()
    },
    liveEngines: () => info.engines.filter((e) => !e.disposed),
    async load() {
      info.loads++
      if (opts.loadDelay) await new Promise<void>((resolve) => pending.push(resolve))
      if (opts.failLoad) throw new Error(`${id}: load failed`)
      return {
        createEngine(create: EngineCreateOptions): RenderEngine {
          if (opts.failCreate) throw new Error(`${id}: create failed`)
          log.push('create')
          info.themeIds.push(create.themeId)
          const canvas = document.createElement('canvas')
          create.container.appendChild(canvas)
          let renders = 0
          let adds = 0
          let worlds = 0
          const engine: FakeEngine = {
            container: create.container,
            canvas,
            lastFrameRef: null,
            firstFrame: null,
            lastFrame: null,
            disposed: false,
            emit: (s) => create.onStatus(s),
            setWorld(w: WorldDescription | null) {
              if (opts.failSetWorldAfter !== undefined && worlds++ >= opts.failSetWorldAfter) throw new Error(`${id}: setWorld failed`)
              log.push(`setWorld:${w ? w.seed : 'null'}`)
            },
            addChunk(index: number) {
              if (opts.failAddAfter !== undefined && adds++ >= opts.failAddAfter) throw new Error(`${id}: addChunk failed`)
              log.push(`add:${index}`)
            },
            removeChunk(index) {
              log.push(`remove:${index}`)
            },
            render(frame) {
              if (opts.failRenderAfter !== undefined && renders >= opts.failRenderAfter) throw new Error(`${id}: render failed`)
              renders++
              engine.lastFrameRef = frame
              log.push('render')
              engine.lastFrame = copyFrame(frame)
              engine.firstFrame ??= engine.lastFrame
            },
            resize() {
              log.push('resize')
            },
            dispose() {
              if (engine.disposed) return
              engine.disposed = true
              canvas.remove()
              log.push('dispose')
            },
          }
          info.engines.push(engine)
          if (opts.emitOnCreate) create.onStatus(opts.emitOnCreate)
          return engine
        },
      }
    },
  }
  return info
}
