import { DEFAULT_ENGINE_ID } from '../world/engines/registry'
import { reqToPromise, txDone } from './idb'

export interface Settings {
  riderKg: number
  bikeKg: number
  ftpW: number
  unitSystem: 'metric' | 'imperial'
  trainerDifficultyPct: number
  /** An engine id from the registry; unknown ids are kept and resolved at use time. */
  graphicsEngine: string
  /** Remembered theme per engine id (engineId → themeId). Unknown ids are kept and resolved at use time. */
  graphicsThemes: Record<string, string>
  /** Route rides pause by themselves when you stop pedalling. */
  autoPauseRoute: boolean
}

export const DEFAULT_SETTINGS: Settings = {
  riderKg: 75,
  bikeKg: 9,
  ftpW: 200,
  unitSystem: 'metric',
  trainerDifficultyPct: 100,
  graphicsEngine: DEFAULT_ENGINE_ID,
  graphicsThemes: {},
  autoPauseRoute: true,
}

const ENGINE_ID = /^[a-z0-9-]+$/
const MAX_ID_LENGTH = 32
const MAX_THEME_ENTRIES = 16

const validId = (v: unknown): v is string => typeof v === 'string' && v.length <= MAX_ID_LENGTH && ENGINE_ID.test(v)

/** Keeps the valid engineId → themeId pairs (at most 16); everything else is dropped. */
function sanitizeThemes(raw: unknown): Record<string, string> {
  const out: Record<string, string> = {}
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return out
  for (const [engineId, themeId] of Object.entries(raw)) {
    if (Object.keys(out).length >= MAX_THEME_ENTRIES) break
    if (validId(engineId) && validId(themeId)) out[engineId] = themeId
  }
  return out
}

function num(v: unknown, fallback: number, min: number, max: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback
  return Math.min(max, Math.max(min, v))
}

/** Field by field: anything bad or missing falls back to the default; numbers are clamped. */
export function sanitizeSettings(raw: unknown): Settings {
  const r = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>
  const d = DEFAULT_SETTINGS
  return {
    riderKg: num(r.riderKg, d.riderKg, 30, 200),
    bikeKg: num(r.bikeKg, d.bikeKg, 3, 30),
    ftpW: num(r.ftpW, d.ftpW, 50, 600),
    unitSystem: r.unitSystem === 'imperial' || r.unitSystem === 'metric' ? r.unitSystem : d.unitSystem,
    trainerDifficultyPct: num(r.trainerDifficultyPct, d.trainerDifficultyPct, 0, 100),
    graphicsEngine: validId(r.graphicsEngine) ? r.graphicsEngine : d.graphicsEngine,
    graphicsThemes: sanitizeThemes(r.graphicsThemes),
    autoPauseRoute: typeof r.autoPauseRoute === 'boolean' ? r.autoPauseRoute : d.autoPauseRoute,
  }
}

export async function loadSettings(db: IDBDatabase): Promise<Settings> {
  const raw = await reqToPromise(db.transaction('kv').objectStore('kv').get('settings'))
  return sanitizeSettings(raw)
}

export async function saveSettings(db: IDBDatabase, s: Settings): Promise<void> {
  const tx = db.transaction('kv', 'readwrite')
  const done = txDone(tx)
  tx.objectStore('kv').put(s, 'settings')
  await done
}
