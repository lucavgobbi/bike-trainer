import { useRideStore } from '../ride/rideStore'
import { useRouteSelection } from '../route/selection'
import { useSettingsStore } from '../state/settingsStore'
import { VIRTUAL_SPEED_SOURCE } from '../state/metrics'
import { useRideMode } from './useRideMode'
import { distanceUnit, formatDistance, formatDuration, metersToDistance } from './units'

function Tile(props: { label: string; value: string; unit: string; source: string }) {
  return (
    <div className="tile">
      <div className="tile-value">
        <span className="tile-number">{props.value}</span>
        <span className="tile-unit">{props.unit}</span>
      </div>
      <div className="tile-source">{`${props.label} · ${props.source}`}</div>
    </div>
  )
}

export default function RideHud() {
  const snap = useRideStore((s) => s.snapshot)
  const rideRoute = useRideStore((s) => s.route)
  const selected = useRouteSelection((s) => s.route)
  const system = useSettingsStore((s) => s.unitSystem)
  const route = rideRoute ?? selected
  const idle = snap.status === 'idle'
  const isWorkout = useRideMode() === 'workout'
  const pct = route && route.lengthM > 0 ? Math.round((snap.distanceM / route.lengthM) * 100) : 0

  return (
    <section aria-label="Ride" className="ride-hud">
      <div className="tiles">
        {!isWorkout && <Tile label="Grade" unit="%" value={idle ? '—' : snap.gradePct.toFixed(1)} source="Route" />}
        {!isWorkout && (
          <Tile
            label="Trainer grade"
            unit="%"
            value={snap.trainerGradePct === null ? '—' : snap.trainerGradePct.toFixed(1)}
            source="Sent to trainer"
          />
        )}
        <Tile
          label="Distance"
          unit={distanceUnit(system)}
          value={metersToDistance(snap.distanceM, system).toFixed(2)}
          source={VIRTUAL_SPEED_SOURCE}
        />
        <Tile label="Elapsed" unit="" value={formatDuration(snap.elapsedS)} source={VIRTUAL_SPEED_SOURCE} />
      </div>
      {route && !isWorkout && (
        <p className="setting-note">
          {`${formatDistance(snap.distanceM, system)} of ${formatDistance(route.lengthM, system)} (${pct}%)`}
        </p>
      )}
    </section>
  )
}
