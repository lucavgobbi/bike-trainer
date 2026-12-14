import { create } from 'zustand'
import { workoutRoad } from '../workout/road'
import type { Workout } from '../workout/types'
import type { Route } from './types'

interface RouteSelection {
  /** The road to ride: the chosen route, or the generated road of the chosen workout. */
  route: Route | null
  /** Set only when a workout is chosen; exactly one of route-ride and workout-ride is selected. */
  workout: Workout | null
  select(route: Route | null): void
  selectWorkout(workout: Workout | null): void
}

/** What to ride (read by the ride controls): a route, or a workout on its generated road. */
export const useRouteSelection = create<RouteSelection>()((set) => ({
  route: null,
  workout: null,
  select: (route) => set({ route, workout: null }),
  selectWorkout: (workout) => set({ workout, route: workout ? workoutRoad(workout) : null }),
}))
