import type { TrainerDevice } from '../devices/types'
import { useRideStore } from '../ride/rideStore'
import { useRouteSelection } from '../route/selection'
import { useLiveStore } from '../state/liveStore'
import { selectDisplayMetrics } from '../state/metrics'
import { useThrottled } from '../state/useThrottled'
import { NOT_PERMITTED } from './controlErrors'

export default function RideControls() {
  const route = useRouteSelection((s) => s.route)
  const status = useRideStore((s) => s.snapshot.status)
  const endReason = useRideStore((s) => s.snapshot.endReason)
  const { startRide, pauseRide, resumeRide, stopRide, reset } = useRideStore.getState()
  const trainer = useLiveStore((s) => s.devices.trainer)
  const error = useLiveStore((s) => s.lastControlError)
  const errorResult = useLiveStore((s) => s.lastControlErrorResult)
  const hasPower = useThrottled(
    (s) =>
      selectDisplayMetrics({
        latest: s.latest,
        names: {},
        mode: 'route',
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
          <button type="button" disabled={!route} onClick={() => route && void startRide(route)}>Start</button>
        )}
        {status === 'riding' && <button type="button" onClick={pauseRide}>Pause</button>}
        {status === 'paused' && <button type="button" onClick={resumeRide}>Resume</button>}
        {active && <button type="button" onClick={() => void stopRide()}>Stop</button>}
        {status === 'finished' && <button type="button" onClick={reset}>New ride</button>}
        {status === 'finished' && <span>{endReason === 'route-end' ? 'Route finished' : 'Ride stopped'}</span>}
      </div>
      {!trainer && <p className="warning">No trainer connected: resistance won't follow the route</p>}
      {noSim && <p className="warning">This trainer doesn't support simulation mode</p>}
      {!hasPower && <p className="warning">No power: you'll coast</p>}
      {error && (
        <div className="alert" role="alert">
          <span>{errorResult === 'controlNotPermitted' ? NOT_PERMITTED : error}</span>
          <button onClick={() => useLiveStore.getState().clearControlError()} aria-label="Dismiss">✕</button>
        </div>
      )}
    </section>
  )
}
