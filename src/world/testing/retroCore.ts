import type { EngineInfo } from '../engine'
import { createEngine, type RendererLike } from '../engines/retro90s'

/** The 90s engine as a registry entry that draws with an injected renderer. */
export function retroEngineInfo(createRenderer: () => RendererLike): EngineInfo {
  return {
    id: 'retro90s',
    name: '90s games',
    description: 'test',
    load: async () => ({ createEngine: (opts) => createEngine({ ...opts, createRenderer }) }),
  }
}
