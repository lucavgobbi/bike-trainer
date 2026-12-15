import { useState } from 'react'
import { downloadBytes } from '../record/download'
import { encodeRideFit, fitFileName } from '../record/fitExport'
import { computeTotals, lapTotals } from '../record/totals'
import type { RideMeta, RideSample } from '../record/types'
import { useSettingsStore } from '../state/settingsStore'
import IconButton from './IconButton'
import RideCharts from './RideCharts'
import { distanceUnit, elevationUnit, formatDistance, formatDuration, formatElevation, kmhToSpeed, metersToDistance, metersToElevation, speedUnit } from './units'
import './RideSummary.css'

const dash = (v: number | null, unit = '') => (v === null ? '—' : `${Math.round(v)}${unit}`)

const tile = (label: string, value: string) => (
  <div className="summary-tile" key={label}>
    <dt>{label}</dt>
    <dd>{value}</dd>
  </div>
)

/** Saves a ride as a FIT file; the encoder is loaded only now. */
export async function exportRide(meta: RideMeta, samples: readonly RideSample[]): Promise<void> {
  downloadBytes(await encodeRideFit(meta, samples), fitFileName(meta))
}

interface Props {
  meta: RideMeta
  samples: readonly RideSample[]
  onDone(): void
}

export default function RideSummary({ meta, samples, onDone }: Props) {
  const units = useSettingsStore((s) => s.unitSystem)
  const [error, setError] = useState<string | null>(null)
  const totals = computeTotals(meta, samples)
  const laps = lapTotals(meta, samples)

  async function onExport() {
    setError(null)
    try {
      await exportRide(meta, samples)
    } catch (e) {
      setError(e instanceof Error ? `Could not export: ${e.message}` : 'Could not export this ride')
    }
  }

  return (
    <section aria-label="Ride summary" className="ride-summary">
      <h2>{meta.name}</h2>
      <dl className="summary-totals">
        {tile('Moving time', formatDuration(totals.movingS))}
        {tile('Elapsed time', formatDuration(totals.elapsedS))}
        {tile('Distance', formatDistance(totals.distanceM, units))}
        {tile('Avg power', dash(totals.avgPowerW, ' W'))}
        {tile('Max power', dash(totals.maxPowerW, ' W'))}
        {tile('NP', dash(totals.npW, ' W'))}
        {tile('Avg heart rate', dash(totals.avgHrBpm, ' bpm'))}
        {tile('Avg cadence', dash(totals.avgCadenceRpm, ' rpm'))}
        {totals.ascentM !== null && tile('Elevation gain', formatElevation(totals.ascentM, units))}
      </dl>
      <RideCharts
        samples={samples}
        mode={meta.mode}
        speed={{ factor: kmhToSpeed(3.6, units), unit: speedUnit(units) }}
        elevation={{ factor: metersToElevation(1, units), unit: elevationUnit(units) }}
      />
      <table className="summary-laps" aria-label="Laps">
        <thead>
          <tr>
            <th>Lap</th>
            <th>Time</th>
            <th>{`Distance (${distanceUnit(units)})`}</th>
            <th>Avg power</th>
          </tr>
        </thead>
        <tbody>
          {meta.laps.map((lap, i) => (
            <tr key={lap.startIndex}>
              <td>{lap.label}</td>
              <td>{formatDuration(laps[i].movingS)}</td>
              <td>{metersToDistance(laps[i].distanceM, units).toFixed(2)}</td>
              <td>{dash(laps[i].avgPowerW, ' W')}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {error && <p role="alert" className="error">{error}</p>}
      <div className="route-actions">
        <button type="button" onClick={() => void onExport()}>Export FIT</button>
        <IconButton action="close" label="Close summary" onClick={onDone} />
      </div>
    </section>
  )
}
