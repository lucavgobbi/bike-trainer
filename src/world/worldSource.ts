import type { RideSnapshot } from '../ride/rideSession'

/** What the 3D world reads from the app, at frame time (never through React). */
export interface WorldSource {
  getSnapshot(): RideSnapshot
  /** Fires when the snapshot changes (about 4 Hz); returns the unsubscribe. */
  subscribe(cb: () => void): () => void
  /** Read per frame, so implementations must be cheap. */
  getCadenceRpm(): number | null
}

export type WorldStatus = 'running' | 'context-lost' | 'error'
