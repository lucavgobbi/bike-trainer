import { useRideStore } from '../ride/rideStore'
import { formatDuration } from './units'
import { WorkoutChart } from './WorkoutChart'
import './WorkoutPanel.css'

/**
 * Workout overlay: current step and target, time left, next step, intensity and the target/actual chart.
 * The ride session publishes snapshots at 4 Hz, so this re-renders at that rate and never per sensor packet.
 */
export default function WorkoutHud() {
  const w = useRideStore((s) => s.snapshot.workout)
  if (!w) return null

  const pct = w.targetW !== null && w.ftpW > 0 ? Math.round((w.targetW / w.ftpW) * 100) : null
  return (
    <section aria-label="Workout" className="workout-hud">
      <div className="workout-lines">
        <div className="workout-step">{w.step ? w.step.label : 'Workout complete'}</div>
        <div className="workout-target">
          {w.step === null ? '—' : w.targetW === null ? 'Free ride' : `${w.targetW} W · ${pct} %`}
        </div>
        <div className="workout-sub">{`Step time left ${formatDuration(w.stepLeftS)}`}</div>
        <div className="workout-sub">{`Next: ${w.next ? w.next.label : 'finish'}`}</div>
        <div className="workout-sub">{`Total time left ${formatDuration(Math.max(0, w.totalS - w.clockS))}`}</div>
        <div className="workout-sub">{`Intensity ${w.intensityPct} %`}</div>
        {w.waitingForTrainer && <div className="workout-waiting">Waiting for trainer…</div>}
      </div>
      <WorkoutChart timeline={w.timeline} totalS={w.totalS} ftpW={w.ftpW} trace={w.trace} traceLen={w.traceLen} nowS={w.clockS} />
    </section>
  )
}
