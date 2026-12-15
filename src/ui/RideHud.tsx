import { useRideStore } from '../ride/rideStore'
import { useSettingsStore } from '../state/settingsStore'
import { VIRTUAL_SPEED_SOURCE } from '../state/metrics'
import type { HudItemId } from '../storage/settings'
import { distanceUnit, formatDuration, metersToDistance } from './units'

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

const NONE: ReadonlySet<HudItemId> = new Set()

export default function RideHud({ hidden = NONE }: { hidden?: ReadonlySet<HudItemId> }) {
  const snap = useRideStore((s) => s.snapshot)
  const system = useSettingsStore((s) => s.unitSystem)
  const idle = snap.status === 'idle'

  return (
    <section aria-label="Ride" className="ride-hud">
      <div className="tiles">
        {!hidden.has('grade') && <Tile label="Grade" unit="%" value={idle ? '—' : snap.gradePct.toFixed(1)} source="Route" />}
        {!hidden.has('trainerGrade') && (
          <Tile
            label="Trainer grade"
            unit="%"
            value={snap.trainerGradePct === null ? '—' : snap.trainerGradePct.toFixed(1)}
            source="Sent to trainer"
          />
        )}
        {!hidden.has('distance') && (
          <Tile
            label="Distance"
            unit={distanceUnit(system)}
            value={metersToDistance(snap.distanceM, system).toFixed(2)}
            source={VIRTUAL_SPEED_SOURCE}
          />
        )}
        {!hidden.has('elapsed') && (
          <Tile label="Elapsed" unit="" value={formatDuration(snap.elapsedS)} source={VIRTUAL_SPEED_SOURCE} />
        )}
      </div>
    </section>
  )
}
