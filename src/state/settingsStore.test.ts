import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { openAppDb, StorageError } from '../storage/idb'
import { wrapDb } from '../storage/idb.test-util'
import { DEFAULT_SETTINGS, loadSettings, saveSettings } from '../storage/settings'
import { resetSettingsStore, useSettingsStore } from './settingsStore'

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
  resetSettingsStore()
})
afterEach(() => {
  resetSettingsStore()
  vi.useRealTimers()
})

async function stored(factory: IDBFactory) {
  const db = await openAppDb(factory)
  try {
    return await loadSettings(db)
  } finally {
    db.close()
  }
}

describe('useSettingsStore', () => {
  it('hydrates saved settings', async () => {
    const factory = new IDBFactory()
    const db = await openAppDb(factory)
    await saveSettings(db, { ...DEFAULT_SETTINGS, riderKg: 66 })
    db.close()
    await useSettingsStore.getState().hydrate(() => openAppDb(factory))
    expect(useSettingsStore.getState().riderKg).toBe(66)
    expect(useSettingsStore.getState().hydrated).toBe(true)
  })

  it('saves after a 500 ms debounce, once for quick updates', async () => {
    const factory = new IDBFactory()
    let writes = 0
    const open = async () =>
      wrapDb(await openAppDb(factory), (m) => {
        if (m === 'readwrite') writes++
      })
    await useSettingsStore.getState().hydrate(open)
    useSettingsStore.getState().update({ riderKg: 80 })
    useSettingsStore.getState().update({ riderKg: 82 })
    await vi.advanceTimersByTimeAsync(499)
    expect(writes).toBe(0)
    await vi.advanceTimersByTimeAsync(1)
    await vi.waitFor(async () => expect((await stored(factory)).riderKg).toBe(82))
    expect(writes).toBe(1)
  })

  it('persists graphicsEngine, including an unknown valid id', async () => {
    const factory = new IDBFactory()
    await useSettingsStore.getState().hydrate(() => openAppDb(factory))
    useSettingsStore.getState().update({ graphicsEngine: 'future-engine' })
    await vi.advanceTimersByTimeAsync(500)
    await vi.waitFor(async () => expect((await stored(factory)).graphicsEngine).toBe('future-engine'))
  })

  it('survives unavailable storage', async () => {
    await useSettingsStore.getState().hydrate(() => Promise.reject(new StorageError('Browser storage is unavailable')))
    const s = useSettingsStore.getState()
    expect(s.hydrated).toBe(true)
    expect(s.riderKg).toBe(75)
    expect(s.storageError).toMatch(/unavailable/)
    s.update({ riderKg: 70 })
    expect(useSettingsStore.getState().riderKg).toBe(70)
  })

  it('keeps edits made before hydration finished, and does not clobber stored fields', async () => {
    const factory = new IDBFactory()
    const db = await openAppDb(factory)
    await saveSettings(db, { ...DEFAULT_SETTINGS, riderKg: 66, ftpW: 300 })
    db.close()
    const p = useSettingsStore.getState().hydrate(() => openAppDb(factory))
    useSettingsStore.getState().update({ riderKg: 90 })
    await p
    expect(useSettingsStore.getState().riderKg).toBe(90)
    expect(useSettingsStore.getState().ftpW).toBe(300)
    await vi.advanceTimersByTimeAsync(500)
    await vi.waitFor(async () => expect((await stored(factory)).riderKg).toBe(90))
    expect((await stored(factory)).ftpW).toBe(300)
  })
})
