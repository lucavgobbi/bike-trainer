import { useRideStore } from '../ride/rideStore'
import { useLiveStore } from '../state/liveStore'
import { selectDisplayMetrics } from '../state/metrics'
import type { WorldSource } from './worldSource'

const CADENCE_CACHE_MS = 250

/** The 3D world's view of the app: ride snapshot and cadence, read at frame time. */
export function createStoreSource(now: () => number = Date.now): WorldSource {
  let cadence: number | null = null
  let cadenceAt = -Infinity
  return {
    getSnapshot: () => useRideStore.getState().snapshot,
    subscribe: (cb) =>
      useRideStore.subscribe((state, prev) => {
        if (state.snapshot !== prev.snapshot) cb()
      }),
    getCadenceRpm() {
      const t = now()
      if (t - cadenceAt >= CADENCE_CACHE_MS || t < cadenceAt) {
        const s = useLiveStore.getState()
        cadence = selectDisplayMetrics({
          latest: s.latest,
          names: {},
          mode: 'route',
          preferredPowerSource: s.preferredPowerSource,
          now: t,
        }).cadence.value
        cadenceAt = t
      }
      return cadence
    },
  }
}
