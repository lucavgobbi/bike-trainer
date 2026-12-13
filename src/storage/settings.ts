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
}

export const DEFAULT_SETTINGS: Settings = {
  riderKg: 75,
  bikeKg: 9,
  ftpW: 200,
  unitSystem: 'metric',
  trainerDifficultyPct: 100,
  graphicsEngine: DEFAULT_ENGINE_ID,
}

const ENGINE_ID = /^[a-z0-9-]+$/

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
    graphicsEngine:
      typeof r.graphicsEngine === 'string' && r.graphicsEngine.length <= 32 && ENGINE_ID.test(r.graphicsEngine)
        ? r.graphicsEngine
        : d.graphicsEngine,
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
