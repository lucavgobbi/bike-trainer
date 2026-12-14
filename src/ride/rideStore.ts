import { create } from 'zustand'
import type { Route } from '../route/types'
import { selectTrainer, useLiveStore } from '../state/liveStore'
import { selectDisplayMetrics } from '../state/metrics'
import { useSettingsStore } from '../state/settingsStore'
import { RideSession, type RideSnapshot } from './rideSession'
import { RouteProgram } from './routeProgram'

export const IDLE_SNAPSHOT: RideSnapshot = {
  distanceM: 0,
  elapsedS: 0,
  speedMs: 0,
  gradePct: 0,
  eleM: 0,
  lat: 0,
  lon: 0,
  finished: false,
  status: 'idle',
  endReason: null,
  powerW: null,
  mode: 'route',
  trainerGradePct: null,
  hasTrainer: false,
}

interface RideStoreState {
  route: Route | null
  snapshot: RideSnapshot
  startRide(route: Route): Promise<void>
  pauseRide(): void
  resumeRide(): void
  stopRide(): Promise<void>
  /** From finished back to idle. */
  reset(): void
}

let session: RideSession | null = null

function currentPower(): number | null {
  const s = useLiveStore.getState()
  return selectDisplayMetrics({
    latest: s.latest,
    names: {},
    mode: 'route',
    preferredPowerSource: s.preferredPowerSource,
    now: Date.now(),
  }).power.value
}

export const useRideStore = create<RideStoreState>()((set, get) => ({
  route: null,
  snapshot: IDLE_SNAPSHOT,

  async startRide(route) {
    await session?.stop()
    const mine = new RideSession({
      program: new RouteProgram(route),
      getSettings: () => {
        const { riderKg, bikeKg, ftpW, unitSystem, trainerDifficultyPct, graphicsEngine, graphicsThemes } = useSettingsStore.getState()
        return { riderKg, bikeKg, ftpW, unitSystem, trainerDifficultyPct, graphicsEngine, graphicsThemes }
      },
      getPowerW: currentPower,
      getTrainer: () => selectTrainer(useLiveStore.getState()),
      now: Date.now,
      // Ignore late snapshots from a session that has been replaced.
      onSnapshot: (snapshot) => {
        if (session === mine) set({ snapshot })
      },
    })
    session = mine
    set({ route, snapshot: IDLE_SNAPSHOT })
    await mine.start()
  },

  pauseRide: () => session?.pause(),
  resumeRide: () => session?.resume(),
  async stopRide() {
    await session?.stop()
  },

  reset() {
    if (get().snapshot.status !== 'finished') return
    session = null
    set({ route: null, snapshot: IDLE_SNAPSHOT })
  },
}))
