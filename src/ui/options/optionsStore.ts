import { create } from 'zustand'

export type OptionsTabId = 'about' | 'info' | 'sensors' | 'display' | 'routes' | 'workouts' | 'history' | 'general' | 'advanced'

export const OPTIONS_TABS: readonly { id: OptionsTabId; label: string }[] = [
  { id: 'about', label: 'About' },
  { id: 'info', label: 'Info' },
  { id: 'sensors', label: 'Sensors' },
  { id: 'display', label: 'Display' },
  { id: 'routes', label: 'Routes' },
  { id: 'workouts', label: 'Workouts' },
  { id: 'history', label: 'History' },
  { id: 'general', label: 'General' },
  { id: 'advanced', label: 'Advanced' },
]

interface OptionsState {
  open: boolean
  tab: OptionsTabId
  /** Opens the dialog, on the given tab or on the one used last. */
  show(tab?: OptionsTabId): void
  close(): void
}

/** Whether the Options dialog is open and on which tab. The tab lasts for the session and is not persisted. */
export const useOptionsStore = create<OptionsState>((set) => ({
  open: false,
  tab: 'about',
  show: (tab) => set((s) => ({ open: true, tab: tab ?? s.tab })),
  close: () => set({ open: false }),
}))
