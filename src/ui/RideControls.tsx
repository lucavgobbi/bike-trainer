import type { TrainerDevice } from '../devices/types'
import { useRideStore } from '../ride/rideStore'
import { useRouteSelection } from '../route/selection'
import { useLiveStore } from '../state/liveStore'
import { selectDisplayMetrics } from '../state/metrics'
import { useThrottled } from '../state/useThrottled'
import { NOT_PERMITTED } from './controlErrors'
import { useOptionsStore } from './options/optionsStore'
import { useRideMode } from './useRideMode'

export default function RideControls() {
  const route = useRouteSelection((s) => s.route)
  const workout = useRouteSelection((s) => s.workout)
  const status = useRideStore((s) => s.snapshot.status)
  const endReason = useRideStore((s) => s.snapshot.endReason)
  const intensityPct = useRideStore((s) => s.snapshot.workout?.intensityPct ?? 100)
  const mode = useRideMode()
  const isWorkout = mode === 'workout'
  // oxlint-disable-next-line react/hooks -- zustand store: getState() is a plain read, not a hook call
  const { startRide, pauseRide, resumeRide, stopRide, reset, skipStep, nudgeIntensity } = useRideStore.getState()
  const trainer = useLiveStore((s) => s.devices.trainer)
  const error = useLiveStore((s) => s.lastControlError)
  const errorResult = useLiveStore((s) => s.lastControlErrorResult)
  const recordingWarning = useRideStore((s) => s.recordingWarning)
  const hasPower = useThrottled(
    (s) =>
      selectDisplayMetrics({
        latest: s.latest,
        names: {},
        mode,
        preferredPowerSource: s.preferredPowerSource,
        now: Date.now(),
      }).power.value !== null,
  )

  const noSim =
    !!trainer && (!('setSimulation' in trainer) || (trainer as TrainerDevice).capabilities?.sim === false)
  const active = status === 'riding' || status === 'paused'

  return (
    <section aria-label="Ride controls" className="ride-controls">
      <div className="route-actions">
        {status === 'idle' && (
          <button
            type="button"
            title={route ? undefined : 'Choose a route or a workout first'}
            onClick={() => (route ? void startRide(route, workout) : useOptionsStore.getState().show('routes'))}
          >
            Start
          </button>
        )}
        {status === 'riding' && <button type="button" onClick={pauseRide}>Pause</button>}
        {status === 'paused' && <button type="button" onClick={resumeRide}>Resume</button>}
        {active && <button type="button" onClick={() => void stopRide()}>Stop</button>}
        {status === 'finished' && <button type="button" onClick={reset}>New ride</button>}
        {status === 'finished' && (
          <span>
            {endReason === 'route-end' ? 'Route finished' : endReason === 'workout-end' ? 'Workout finished' : 'Ride stopped'}
          </span>
        )}
      </div>
      {active && isWorkout && (
        <div className="route-actions" role="group" aria-label="Workout controls">
          <button type="button" onClick={skipStep}>Skip step</button>
          <button type="button" aria-label="Intensity down" onClick={() => nudgeIntensity(-5)}>−</button>
          <span aria-label="Intensity">{`${intensityPct}%`}</span>
          <button type="button" aria-label="Intensity up" onClick={() => nudgeIntensity(5)}>+</button>
        </div>
      )}
      {!trainer && (
        <p className="warning">
          {isWorkout
            ? 'No trainer connected: the workout clock waits for it'
            : "No trainer connected: resistance won't follow the route"}
        </p>
      )}
      {noSim && !isWorkout && <p className="warning">This trainer doesn't support simulation mode</p>}
      {!hasPower && <p className="warning">No power: you'll coast</p>}
      {recordingWarning && <p className="warning" role="status">{`Ride not being saved: ${recordingWarning}`}</p>}
      {error && (
        <div className="alert" role="alert">
          <span>{errorResult === 'controlNotPermitted' ? NOT_PERMITTED : error}</span>
          <button onClick={() => useLiveStore.getState().clearControlError()} aria-label="Dismiss">✕</button>
        </div>
      )}
    </section>
  )
}
