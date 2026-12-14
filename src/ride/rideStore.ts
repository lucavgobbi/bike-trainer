import { create } from 'zustand'
import type { Route } from '../route/types'
import { selectTrainer, useLiveStore } from '../state/liveStore'
import { selectDisplayMetrics, type RideMode } from '../state/metrics'
import type { Workout } from '../workout/types'
import { WorkoutProgram } from './workoutProgram'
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
  /** The running (or just finished) ride's own copy of its workout; null for a route ride. */
  workout: Workout | null
  snapshot: RideSnapshot
  /** With a workout, `route` is its generated road. */
  startRide(route: Route, workout?: Workout | null): Promise<void>
  /** Workout rides only. */
  skipStep(): void
  setIntensity(pct: number): void
  nudgeIntensity(deltaPct: number): void
  pauseRide(): void
  resumeRide(): void
  stopRide(): Promise<void>
  /** From finished back to idle. */
  reset(): void
}

let session: RideSession | null = null
let workoutProgram: WorkoutProgram | null = null

function currentPower(mode: RideMode): number | null {
  const s = useLiveStore.getState()
  return selectDisplayMetrics({
    latest: s.latest,
    names: {},
    mode,
    preferredPowerSource: s.preferredPowerSource,
    now: Date.now(),
  }).power.value
}

export const useRideStore = create<RideStoreState>()((set, get) => ({
  route: null,
  workout: null,
  snapshot: IDLE_SNAPSHOT,

  async startRide(route, workout = null) {
    await session?.stop()
    // The ride works on its own copy: editing or deleting the workout mid-ride changes nothing.
    const own = workout ? structuredClone(workout) : null
    const program = own ? new WorkoutProgram(own, route) : new RouteProgram(route)
    const mode = program.mode
    const mine = new RideSession({
      program,
      getSettings: () => {
        const { riderKg, bikeKg, ftpW, unitSystem, trainerDifficultyPct, graphicsEngine, graphicsThemes } = useSettingsStore.getState()
        return { riderKg, bikeKg, ftpW, unitSystem, trainerDifficultyPct, graphicsEngine, graphicsThemes }
      },
      getPowerW: () => currentPower(mode),
      getTrainer: () => selectTrainer(useLiveStore.getState()),
      now: Date.now,
      // Ignore late snapshots from a session that has been replaced.
      onSnapshot: (snapshot) => {
        if (session === mine) set({ snapshot })
      },
    })
    session = mine
    workoutProgram = program instanceof WorkoutProgram ? program : null
    set({ route, workout: own, snapshot: IDLE_SNAPSHOT })
    await mine.start()
  },

  skipStep: () => workoutProgram?.skipStep(),
  setIntensity: (pct) => workoutProgram?.setIntensity(pct),
  // Relative to the program's own value, so quick repeated clicks never read a stale snapshot.
  nudgeIntensity: (deltaPct) => workoutProgram?.setIntensity(workoutProgram.intensity + deltaPct),

  pauseRide: () => session?.pause(),
  resumeRide: () => session?.resume(),
  async stopRide() {
    await session?.stop()
  },

  reset() {
    if (get().snapshot.status !== 'finished') return
    session = null
    workoutProgram = null
    set({ route: null, workout: null, snapshot: IDLE_SNAPSHOT })
  },
}))
