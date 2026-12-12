import { useRef, useState } from 'react'
import type { TrainerDevice } from '../devices/types'
import { useRideStore } from '../ride/rideStore'
import { useLiveStore } from '../state/liveStore'
import { NOT_PERMITTED } from './controlErrors'

const VALUE_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'])

export default function TrainerControls() {
  const trainer = useLiveStore((s) => s.devices.trainer)
  const status = useLiveStore((s) => s.status.trainer)
  const error = useLiveStore((s) => s.lastControlError)
  const errorResult = useLiveStore((s) => s.lastControlErrorResult)
  const [grade, setGrade] = useState(0)
  // Tied to the trainer instance, so a detached/replaced trainer never inherits it.
  const lastSent = useRef<{ trainer: unknown; grade: number } | null>(null)
  const pending = useRef<{ trainer: unknown; grade: number } | null>(null)
  const [prevTrainer, setPrevTrainer] = useState(trainer)
  if (prevTrainer !== trainer) {
    setPrevTrainer(trainer)
    setGrade(0)
  }
  const [watts, setWatts] = useState(150)
  const rideActive = useRideStore((s) => s.snapshot.status === 'riding' || s.snapshot.status === 'paused')
  const canControl = !!trainer && 'setSimulation' in trainer && status === 'connected'
  const enabled = canControl && !rideActive

  // Failures reject AND reach the store via onControlError; the store drives the alert.
  const swallow = () => {}
  const sendGrade = (value: number) => {
    if (!enabled) return
    const t = trainer as TrainerDevice
    const last = lastSent.current
    if (last && last.trainer === t && last.grade === value) return
    const p = pending.current
    if (p && p.trainer === t && p.grade === value) return // same release reported twice
    const mine = { trainer: t, grade: value }
    pending.current = mine
    // Record only after success, so a refused send can be retried at the same value.
    t.setSimulation(value).then(
      () => {
        lastSent.current = mine
      },
      swallow,
    ).finally(() => {
      if (pending.current === mine) pending.current = null
    })
  }

  const sendWatts = () => {
    if (enabled) (trainer as TrainerDevice).setTargetPower(watts).catch(swallow)
  }

  return (
    <section aria-label="Trainer controls" className="panel">
      <h2>Trainer controls</h2>
      {error && (
        <div className="alert" role="alert">
          <span>{errorResult === 'controlNotPermitted' ? NOT_PERMITTED : error}</span>
          <button onClick={() => useLiveStore.getState().clearControlError()} aria-label="Dismiss">✕</button>
        </div>
      )}
      {rideActive && <p className="setting-note">A route ride is controlling the trainer</p>}
      <label className="control">
        <span>Grade: <strong>{grade.toFixed(1)}%</strong></span>
        <input
          type="range" min={-10} max={20} step={0.5} value={grade} disabled={!enabled}
          aria-label="Grade"
          onChange={(e) => setGrade(Number(e.target.value))}
          // Capture the pointer so a release outside the slider still ends the drag here.
          onPointerDown={(e) => e.currentTarget.setPointerCapture?.(e.pointerId)}
          onPointerUp={(e) => sendGrade(Number(e.currentTarget.value))}
          onPointerCancel={(e) => sendGrade(Number(e.currentTarget.value))}
          onLostPointerCapture={(e) => sendGrade(Number(e.currentTarget.value))}
          onKeyUp={(e) => {
            if (VALUE_KEYS.has(e.key)) sendGrade(Number(e.currentTarget.value))
          }}
        />
      </label>
      <div className="control">
        <label>
          <span>ERG target (W)</span>
          <input
            type="number" min={0} step={5} value={watts} disabled={!enabled}
            aria-label="ERG watts"
            onChange={(e) => setWatts(Number(e.target.value))}
          />
        </label>
        <button onClick={sendWatts} disabled={!enabled}>Set</button>
      </div>
    </section>
  )
}
