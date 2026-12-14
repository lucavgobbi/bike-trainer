import { useRideStore } from '../ride/rideStore'
import { useRouteSelection } from '../route/selection'
import type { RideMode } from '../state/metrics'

/** The mode of the ride that exists (until reset), else of what is selected to ride. */
export function useRideMode(): RideMode {
  const status = useRideStore((s) => s.snapshot.status)
  const rideMode = useRideStore((s) => s.snapshot.mode)
  const selectedWorkout = useRouteSelection((s) => s.workout !== null)
  if (status !== 'idle') return rideMode
  return selectedWorkout ? 'workout' : 'route'
}
