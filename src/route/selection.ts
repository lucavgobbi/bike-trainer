import { create } from 'zustand'
import type { Route } from './types'

/** The route chosen to ride (read by the ride controls). */
export const useRouteSelection = create<{ route: Route | null; select(route: Route | null): void }>()((set) => ({
  route: null,
  select: (route) => set({ route }),
}))
