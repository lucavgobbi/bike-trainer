import { create } from 'zustand'
import type { RideMeta, RideSample } from './types'

export interface ViewedRide {
  meta: RideMeta
  samples: readonly RideSample[]
}

interface ViewState {
  /** A saved ride opened from the Rides list or recovered by the banner; shown as the ride summary. */
  viewed: ViewedRide | null
  open(ride: ViewedRide): void
  close(): void
}

export const useViewStore = create<ViewState>()((set) => ({
  viewed: null,
  open: (viewed) => set({ viewed }),
  close: () => set({ viewed: null }),
}))
