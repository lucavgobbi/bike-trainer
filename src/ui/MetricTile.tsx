import type { DisplayMetric } from '../state/metrics'

interface Props {
  label: string
  unit: string
  metric: DisplayMetric
  /** Digits after the decimal point (default 0). */
  decimals?: number
}

export default function MetricTile({ label, unit, metric, decimals = 0 }: Props) {
  return (
    <div className="tile">
      <div className="tile-value">
        <span className="tile-number">{metric.value === null ? '—' : metric.value.toFixed(decimals)}</span>
        <span className="tile-unit">{unit}</span>
      </div>
      <div className="tile-source">{`${label} · ${metric.sourceName ?? 'no source'}`}</div>
    </div>
  )
}
