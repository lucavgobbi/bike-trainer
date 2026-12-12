import { useStore } from 'zustand'
import { simRider, type SimRiderState } from '../devices/sim/simRider'
import { useLiveStore } from '../state/liveStore'

const SLIDERS: { key: keyof SimRiderState; label: string; min: number; max: number; unit: string }[] = [
  { key: 'power', label: 'Rider power', min: 0, max: 1000, unit: 'W' },
  { key: 'cadence', label: 'Rider cadence', min: 0, max: 130, unit: 'rpm' },
  { key: 'powerMeterOffsetPct', label: 'Power meter offset', min: -10, max: 10, unit: '%' },
]

export default function SimControls() {
  const anySim = useLiveStore((s) => Object.values(s.devices).some((d) => d.simulated))
  const rider = useStore(simRider)
  if (!anySim) return null
  return (
    <section aria-label="Simulation controls" className="panel">
      <h2>Simulated rider</h2>
      {SLIDERS.map(({ key, label, min, max, unit }) => (
        <label className="control" key={key}>
          <span>{label}: <strong>{rider[key]} {unit}</strong></span>
          <input
            type="range" min={min} max={max} step={1} value={rider[key]} aria-label={label}
            onChange={(e) => simRider.setState({ [key]: Number(e.target.value) })}
          />
        </label>
      ))}
    </section>
  )
}
