import { cleanup, render, screen } from '@testing-library/react'
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { resetSettingsStore, useSettingsStore } from '../state/settingsStore'
import { openAppDb } from '../storage/idb'
import { DEFAULT_SETTINGS, saveSettings } from '../storage/settings'
import App from './App'

beforeEach(() => resetSettingsStore())
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  resetSettingsStore()
})

test('stored settings are loaded when the app mounts', async () => {
  const factory = new IDBFactory()
  vi.stubGlobal('indexedDB', factory)
  const db = await openAppDb(factory)
  await saveSettings(db, { ...DEFAULT_SETTINGS, riderKg: 82, unitSystem: 'imperial' })
  db.close()

  render(<App />)
  await vi.waitFor(() => expect(useSettingsStore.getState().hydrated).toBe(true))
  expect(useSettingsStore.getState().riderKg).toBe(82)
  expect((screen.getByLabelText(/Rider weight/) as HTMLInputElement).value).toBe('180.8')
})
