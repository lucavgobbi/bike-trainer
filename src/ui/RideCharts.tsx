import type { RideSample } from '../record/types'
import './RideSummary.css'

const W = 600
const H = 100

const r = (n: number) => Math.round(n * 100) / 100

/** A line over riding time; a missing value (null) breaks the line instead of dropping to zero. */
function Chart({ label, unit, values }: { label: string; unit: string; values: readonly (number | null)[] }) {
  const present = values.filter((v): v is number => v !== null)
  if (present.length === 0) return null
  const min = Math.min(...present)
  const max = Math.max(...present)
  const span = max - min || 1
  const x = (i: number) => r((i / Math.max(1, values.length - 1)) * W)
  const y = (v: number) => r(H - 4 - ((v - min) / span) * (H - 8))
  let d = ''
  let pen = false
  for (const [i, v] of values.entries()) {
    if (v === null) {
      pen = false
      continue
    }
    d += `${pen ? 'L' : 'M'}${x(i)},${y(v)}`
    pen = true
  }
  return (
    <figure className="ride-chart">
      <figcaption>{`${label} · ${Math.round(min)}–${Math.round(max)} ${unit}`}</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`${label} chart`}>
        <path className="rc-line" d={d} />
      </svg>
    </figure>
  )
}

interface Props {
  samples: readonly RideSample[]
  mode: 'route' | 'workout'
  /** Converts m/s to the speed shown. */
  speed: { factor: number; unit: string }
  elevation: { factor: number; unit: string }
}

export default function RideCharts({ samples, mode, speed, elevation }: Props) {
  if (samples.length === 0) return null
  return (
    <div className="ride-charts">
      <Chart label="Power" unit="W" values={samples.map((s) => s.powerW)} />
      <Chart label="Heart rate" unit="bpm" values={samples.map((s) => s.hrBpm)} />
      <Chart label="Speed" unit={speed.unit} values={samples.map((s) => s.speedMs * speed.factor)} />
      {mode === 'route' && (
        <Chart label="Elevation" unit={elevation.unit} values={samples.map((s) => (s.eleM === null ? null : s.eleM * elevation.factor))} />
      )}
    </div>
  )
}
