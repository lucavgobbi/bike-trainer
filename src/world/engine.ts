import type { FrameState } from './frameState'
import type { RoadPath } from './roadPath'

/** What an engine reports about itself. Anything else (a throw from render, say) counts as 'error'. */
export type EngineStatus = 'context-lost' | 'context-restored' | 'error'

export interface EngineCreateOptions {
  /** The engine mounts its canvas here and removes it in dispose(). */
  container: HTMLElement
  onStatus(s: EngineStatus): void
  /** One of the engine's own themes (EngineInfo.themes). The core resolves unknown ids to the default first. */
  themeId: string
}

/** All the core knows about the world: the road (its `lengthM` is the route length) and the seed. The engine's theme does the rest. */
export interface WorldDescription {
  path: RoadPath
  seed: number
}

/** One way of drawing the world. The core decides what exists and where; the engine only draws. */
export interface RenderEngine {
  /** null clears the world (and every chunk). */
  setWorld(world: WorldDescription | null): void
  /** The engine builds chunk `index` from its own theme, the world's path and its seed. */
  addChunk(index: number): void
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

/** Static metadata about a theme an engine offers. The theme's code lives under the engine and loads with it. */
export interface ThemeInfo {
  id: string
  name: string
  description: string
}

/** A registry entry: cheap to hold, the engine's code is only loaded by load(). */
export interface EngineInfo {
  id: string
  name: string
  description: string
  /** The themes this engine can draw. Never empty. */
  themes: readonly ThemeInfo[]
  /** One of `themes`. */
  defaultThemeId: string
  load(): Promise<EngineModule>
}

/** An unknown (or missing) theme id gives the engine's default. */
export function resolveThemeId(engine: Pick<EngineInfo, 'themes' | 'defaultThemeId'>, themeId?: string): string {
  return engine.themes.some((t) => t.id === themeId) ? themeId! : engine.defaultThemeId
}
