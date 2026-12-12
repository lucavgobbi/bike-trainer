import { createStore } from 'zustand/vanilla'

export interface SimRiderState {
  power: number
  cadence: number
  /** How much higher the simulated power meter reads than the trainer, in percent. */
  powerMeterOffsetPct: number
}

/** Shared rider the simulated devices read from; the UI can change it live. */
export const simRider = createStore<SimRiderState>(() => ({
  power: 150,
  cadence: 85,
  powerMeterOffsetPct: 3,
}))
