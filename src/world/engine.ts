import type { FrameState } from './frameState'
import type { ChunkLayout } from './layout'
import type { RoadPath } from './roadPath'
import type { ThemeLook } from './theme'

/** What an engine reports about itself. Anything else (a throw from render, say) counts as 'error'. */
export type EngineStatus = 'context-lost' | 'context-restored' | 'error'

export interface EngineCreateOptions {
  /** The engine mounts its canvas here and removes it in dispose(). */
  container: HTMLElement
  onStatus(s: EngineStatus): void
}

export interface WorldDescription {
  path: RoadPath
  seed: number
  look: ThemeLook
}

/** One way of drawing the world. The core decides what exists and where; the engine only draws. */
export interface RenderEngine {
  /** null clears the world (and every chunk). */
  setWorld(world: WorldDescription | null): void
  addChunk(layout: ChunkLayout): void
  removeChunk(index: number): void
  /** `frame` is reused by the core: read it now, do not keep it. */
  render(frame: Readonly<FrameState>): void
  resize(widthPx: number, heightPx: number, pixelRatio: number): void
  /** Releases everything, including the canvas. */
  dispose(): void
}

export interface EngineModule {
  /** May throw (no WebGL context, unsupported feature). */
  createEngine(opts: EngineCreateOptions): RenderEngine
}

/** A registry entry: cheap to hold, the engine's code is only loaded by load(). */
export interface EngineInfo {
  id: string
  name: string
  description: string
  load(): Promise<EngineModule>
}
