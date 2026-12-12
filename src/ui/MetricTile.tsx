import type { DisplayMetric } from '../state/metrics'

interface Props {
  label: string
  unit: string
  metric: DisplayMetric
}

export default function MetricTile({ label, unit, metric }: Props) {
  return (
    <div className="tile">
      <div className="tile-value">
        <span className="tile-number">{metric.value === null ? '—' : Math.round(metric.value)}</span>
        <span className="tile-unit">{unit}</span>
      </div>
      <div className="tile-source">{`${label} · ${metric.sourceName ?? 'no source'}`}</div>
    </div>
  )
}
