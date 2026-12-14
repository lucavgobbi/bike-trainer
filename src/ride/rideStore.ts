import { create } from 'zustand'
import type { Route } from '../route/types'
import { selectTrainer, useLiveStore } from '../state/liveStore'
import { selectDisplayMetrics, type RideMode } from '../state/metrics'
import type { Workout } from '../workout/types'
import { WorkoutProgram } from './workoutProgram'
import { useSettingsStore } from '../state/settingsStore'
import { RideSession, type RideSnapshot } from './rideSession'
import { RouteProgram } from './routeProgram'
import { Autosaver } from '../record/autosave'
import { Recorder } from '../record/recorder'
import type { RideMeta, RideSample } from '../record/types'
import { openAppDb } from '../storage/idb'
import { RideLibrary } from '../storage/rideLibrary'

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
  pausedBy: null,
}

interface RideStoreState {
  route: Route | null
  /** The running (or just finished) ride's own copy of its workout; null for a route ride. */
  workout: Workout | null
  snapshot: RideSnapshot
  /** The running (or just finished) ride's recorder. */
  recorder: Recorder | null
  /** Set when the ride finishes; complete even if saving to storage failed. */
  lastRide: { meta: RideMeta; samples: readonly RideSample[] } | null
  /** Non-null while saving the ride to browser storage is failing; the ride itself carries on. */
  recordingWarning: string | null
  /** Counts finished rides whose final save has completed (or failed); lists refresh on it. */
  savedCount: number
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
/** The latest autosave in flight; awaited when a ride stops or the next one starts. */
let saving: Promise<void> = Promise.resolve()
let library: RideLibrary | null = null

export const getRideLibrary = () => (library ??= new RideLibrary(() => openAppDb()))

/** Test hook: where rides are saved. */
export function setRideLibrary(lib: RideLibrary | null): void {
  library = lib
}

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
  recorder: null,
  lastRide: null,
  recordingWarning: null,
  savedCount: 0,

  async startRide(route, workout = null) {
    await session?.stop()
    await saving
    // The ride works on its own copy: editing or deleting the workout mid-ride changes nothing.
    const own = workout ? structuredClone(workout) : null
    const program = own ? new WorkoutProgram(own, route) : new RouteProgram(route)
    const mode = program.mode
    const recorder = new Recorder({
      id: crypto.randomUUID(),
      name: own ? own.name : route.name,
      mode,
      startT: Date.now(),
    })
    const autosaver = new Autosaver(getRideLibrary(), recorder, {
      onError: (error) => set({ recordingWarning: error }),
    })
    let wasPaused = false
    let finished = false
    const record = (snapshot: RideSnapshot) => {
      if (snapshot.status === 'finished') {
        if (finished) return
        finished = true
        const now = Date.now()
        recorder.finish(now)
        set({ lastRide: { meta: recorder.meta, samples: recorder.samples } })
        saving = autosaver.stop().then(() => set((s) => ({ savedCount: s.savedCount + 1 })))
        return
      }
      const now = Date.now()
      const live = useLiveStore.getState()
      const metrics = selectDisplayMetrics({
        latest: live.latest,
        names: {},
        mode,
        preferredPowerSource: live.preferredPowerSource,
        now,
      })
      recorder.observe({ nowMs: now, snapshot, cadenceRpm: metrics.cadence.value, hrBpm: metrics.heartRate.value })
      const paused = snapshot.status === 'paused'
      if (paused && !wasPaused) saving = autosaver.flush()
      wasPaused = paused
    }
    const mine = new RideSession({
      program,
      getSettings: () => {
        const { riderKg, bikeKg, ftpW, unitSystem, trainerDifficultyPct, graphicsEngine, graphicsThemes, autoPauseRoute } = useSettingsStore.getState()
        return { riderKg, bikeKg, ftpW, unitSystem, trainerDifficultyPct, graphicsEngine, graphicsThemes, autoPauseRoute }
      },
      getPowerW: () => currentPower(mode),
      getTrainer: () => selectTrainer(useLiveStore.getState()),
      now: Date.now,
      getPedalling: () => {
        const s = useLiveStore.getState()
        const m = selectDisplayMetrics({ latest: s.latest, names: {}, mode, preferredPowerSource: s.preferredPowerSource, now: Date.now() })
        return (m.cadence.value ?? 0) > 0 || (m.power.value ?? 0) > 0
      },
      // A getter, so the setting applies to a ride that is already running.
      get autoPause() {
        return useSettingsStore.getState().autoPauseRoute
      },
      // Ignore late snapshots from a session that has been replaced.
      onSnapshot: (snapshot) => {
        if (session !== mine) return
        set({ snapshot })
        record(snapshot)
      },
    })
    session = mine
    workoutProgram = program instanceof WorkoutProgram ? program : null
    set({ route, workout: own, snapshot: IDLE_SNAPSHOT, recorder, lastRide: null, recordingWarning: null })
    autosaver.start()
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
    await saving
  },

  reset() {
    if (get().snapshot.status !== 'finished') return
    session = null
    workoutProgram = null
    set({ route: null, workout: null, snapshot: IDLE_SNAPSHOT, recorder: null, lastRide: null, recordingWarning: null })
  },
}))
