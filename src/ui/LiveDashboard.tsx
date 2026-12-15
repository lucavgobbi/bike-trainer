import type { HudItemId } from '../storage/settings'
import { useLiveStore } from '../state/liveStore'
import { selectDisplayMetrics, type DisplayMetric } from '../state/metrics'
import { selectRideMode } from '../state/liveStore'
import { useThrottled } from '../state/useThrottled'
import { useRideStore } from '../ride/rideStore'
import { useSettingsStore } from '../state/settingsStore'
import MetricTile from './MetricTile'
import { kmhToSpeed, speedUnit } from './units'

/** Flat primitives, so the throttled shallow comparison only re-renders on real changes. */
function selectDashboard(s: ReturnType<typeof useLiveStore.getState>) {
  const ride = useRideStore.getState().snapshot
  const rideActive = ride.status === 'riding' || ride.status === 'paused'
  const m = selectDisplayMetrics({
    latest: s.latest,
    names: {
      trainer: s.devices.trainer?.name,
      powerMeter: s.devices.powerMeter?.name,
      heartRate: s.devices.heartRate?.name,
    },
    mode: selectRideMode(s),
    preferredPowerSource: s.preferredPowerSource,
    now: Date.now(),
    virtualSpeedKmh: rideActive ? ride.speedMs * 3.6 : null,
  })
  return {
    pv: m.power.value, ps: m.power.sourceName,
    cv: m.cadence.value, cs: m.cadence.sourceName,
    sv: m.speedKmh.value, ss: m.speedKmh.sourceName,
    hv: m.heartRate.value, hs: m.heartRate.sourceName,
  }
}

const metric = (value: number | null, sourceName: string | null): DisplayMetric => ({ value, sourceName })

const NONE: ReadonlySet<HudItemId> = new Set()

export default function LiveDashboard({ hidden = NONE }: { hidden?: ReadonlySet<HudItemId> }) {
  const d = useThrottled(selectDashboard)
  const system = useSettingsStore((s) => s.unitSystem)
  return (
    <section aria-label="Live metrics">
      <div className="tiles">
        {!hidden.has('power') && <MetricTile label="Power" unit="W" metric={metric(d.pv, d.ps)} />}
        {!hidden.has('cadence') && <MetricTile label="Cadence" unit="rpm" metric={metric(d.cv, d.cs)} />}
        {!hidden.has('speed') && (
          <MetricTile
            label="Speed"
            unit={speedUnit(system)}
            decimals={1}
            metric={metric(d.sv === null ? null : kmhToSpeed(d.sv, system), d.ss)}
          />
        )}
        {!hidden.has('heartRate') && <MetricTile label="Heart rate" unit="bpm" metric={metric(d.hv, d.hs)} />}
      </div>
    </section>
  )
}
