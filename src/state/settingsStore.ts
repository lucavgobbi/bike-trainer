import { create } from 'zustand'
import { openAppDb } from '../storage/idb'
import { DEFAULT_SETTINGS, loadSettings, sanitizeSettings, saveSettings, type Settings } from '../storage/settings'

const SAVE_DEBOUNCE_MS = 500
const SAVE_FAILED = "Settings can't be saved in this browser"

type Opener = () => Promise<IDBDatabase>

export interface SettingsState extends Settings {
  hydrated: boolean
  storageError: string | null
  hydrate(open?: Opener): Promise<void>
  update(patch: Partial<Settings>): void
}

// Module-level bookkeeping (not render state).
let opener: Opener = () => openAppDb()
let saveTimer: ReturnType<typeof setTimeout> | null = null
const touched = new Set<keyof Settings>() // fields the user changed (so hydrate doesn't overwrite them)

/** The persisted fields of a settings-store state. */
export function pickSettings(s: Settings): Settings {
  return {
    riderKg: s.riderKg,
    bikeKg: s.bikeKg,
    ftpW: s.ftpW,
    unitSystem: s.unitSystem,
    trainerDifficultyPct: s.trainerDifficultyPct,
    graphicsEngine: s.graphicsEngine,
    graphicsThemes: s.graphicsThemes,
    autoPauseRoute: s.autoPauseRoute,
    hudLayout: s.hudLayout,
    hudSize: s.hudSize,
    hudHidden: s.hudHidden,
    show3d: s.show3d,
    showByteInspector: s.showByteInspector,
    showFrameStats: s.showFrameStats,
  }
}

function scheduleSave() {
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = setTimeout(() => void save(), SAVE_DEBOUNCE_MS)
}

async function save() {
  saveTimer = null
  const state = useSettingsStore.getState()
  // Before hydration finished we'd overwrite stored fields with defaults; hydrate reschedules instead.
  if (!state.hydrated) return
  try {
    const db = await opener()
    try {
      await saveSettings(db, pickSettings(state))
    } finally {
      db.close()
    }
  } catch {
    useSettingsStore.setState({ storageError: SAVE_FAILED })
  }
}

export const useSettingsStore = create<SettingsState>((set, get) => ({
  ...DEFAULT_SETTINGS,
  hydrated: false,
  storageError: null,

  async hydrate(open = () => openAppDb()) {
    opener = open
    try {
      const db = await open()
      let stored: Settings
      try {
        stored = await loadSettings(db)
      } finally {
        db.close()
      }
      const patch: Partial<Settings> = {}
      for (const k of Object.keys(stored) as (keyof Settings)[]) {
        if (!touched.has(k)) (patch as Record<string, unknown>)[k] = stored[k]
      }
      set({ ...patch, hydrated: true, storageError: null })
      if (touched.size > 0) scheduleSave()
    } catch (e) {
      set({ hydrated: true, storageError: e instanceof Error ? e.message : SAVE_FAILED })
    }
  },

  update(patch) {
    const next = sanitizeSettings({ ...pickSettings(get()), ...patch })
    for (const k of Object.keys(patch) as (keyof Settings)[]) touched.add(k)
    set(next)
    scheduleSave()
  },
}))

/** Test helper: back to defaults, no pending save, nothing marked as user-changed. */
export function resetSettingsStore() {
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = null
  touched.clear()
  opener = () => openAppDb()
  useSettingsStore.setState({ ...DEFAULT_SETTINGS, hydrated: false, storageError: null })
}
