import type { EngineInfo } from '../engine'

export const DEFAULT_ENGINE_ID = 'modern'
/** Used when the chosen engine cannot start. */
export const FALLBACK_ENGINE_ID = 'retro90s'

/** Static and cheap: each engine's code is its own lazy chunk, loaded only by `load()`. */
export const ENGINES: readonly EngineInfo[] = [
  {
    id: 'modern',
    name: 'Modern',
    description: 'Clean stylised look with soft shadows, outlines and textures.',
    themes: [
      { id: 'waterfront', name: 'Waterfront', description: 'A sunny quay with boats, palms and a city skyline.' },
      { id: 'countryside', name: 'Countryside', description: 'Rolling farmland with barns, grazing animals and wind turbines.' },
    ],
    defaultThemeId: 'waterfront',
    load: () => import('./modern/index'),
  },
  {
    id: 'retro90s',
    name: '90s games',
    description: "Flat colours and chunky shapes, like it's 1996.",
    themes: [{ id: 'waterfront', name: 'Waterfront', description: 'A flat-shaded seafront road with blocky buildings.' }],
    defaultThemeId: 'waterfront',
    load: () => import('./retro90s/index'),
  },
]

/** An unknown or removed id gives the default engine. */
export function resolveEngine(id: string): EngineInfo {
  return ENGINES.find((e) => e.id === id) ?? ENGINES.find((e) => e.id === DEFAULT_ENGINE_ID)!
}
