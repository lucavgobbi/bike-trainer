import type { TrainerDevice } from '../devices/types'
import { useLiveStore } from '../state/liveStore'
import { selectDisplayMetrics, type DisplayMetric } from '../state/metrics'
import { selectRideMode } from '../state/liveStore'
import { useThrottled } from '../state/useThrottled'
import MetricTile from './MetricTile'

/** Flat primitives, so the throttled shallow comparison only re-renders on real changes. */
function selectDashboard(s: ReturnType<typeof useLiveStore.getState>) {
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
  })
  const trainer = s.devices.trainer
  const mode = (trainer as Partial<TrainerDevice> | undefined)?.controlMode ?? null
  return {
    pv: m.power.value, ps: m.power.sourceName,
    cv: m.cadence.value, cs: m.cadence.sourceName,
    sv: m.speedKmh.value, ss: m.speedKmh.sourceName,
    hv: m.heartRate.value, hs: m.heartRate.sourceName,
    mode,
  }
}

const metric = (value: number | null, sourceName: string | null): DisplayMetric => ({ value, sourceName })

export default function LiveDashboard() {
  const d = useThrottled(selectDashboard)
  return (
    <section aria-label="Live metrics">
      <div className="mode">Mode: <strong>{d.mode ? d.mode.toUpperCase() : '—'}</strong></div>
      <div className="tiles">
        <MetricTile label="Power" unit="W" metric={metric(d.pv, d.ps)} />
        <MetricTile label="Cadence" unit="rpm" metric={metric(d.cv, d.cs)} />
        <MetricTile label="Speed" unit="km/h" metric={metric(d.sv, d.ss)} />
        <MetricTile label="Heart rate" unit="bpm" metric={metric(d.hv, d.hs)} />
      </div>
    </section>
  )
}
