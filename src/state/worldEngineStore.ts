import { create } from 'zustand'
import type { FrameStats } from '../world/frameStats'

export interface WorldEngineState {
  /** The engine drawing right now; null while loading or when there is no 3D view. */
  runningId: string | null
  /** True when the chosen engine could not start and the fallback is showing. */
  fellBack: boolean
  /** Whether this browser can create a WebGL context at all. */
  webgl: boolean
  /** Frame rate and worst frame of the running engine; null when no 3D view is running. */
  stats: FrameStats | null
}

/** Written by WorldStage, read by SettingsPanel. */
export const useWorldEngineStore = create<WorldEngineState>(() => ({ runningId: null, fellBack: false, webgl: true, stats: null }))

export function resetWorldEngineStore() {
  useWorldEngineStore.setState({ runningId: null, fellBack: false, webgl: true, stats: null })
}
