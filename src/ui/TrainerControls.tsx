import { useRef, useState } from 'react'
import type { TrainerDevice } from '../devices/types'
import { useLiveStore } from '../state/liveStore'

const VALUE_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'])
const NOT_PERMITTED = 'The trainer refused control. Close the Wahoo app or Zwift and reconnect.'

export default function TrainerControls() {
  const trainer = useLiveStore((s) => s.devices.trainer)
  const status = useLiveStore((s) => s.status.trainer)
  const error = useLiveStore((s) => s.lastControlError)
  const errorResult = useLiveStore((s) => s.lastControlErrorResult)
  const [grade, setGrade] = useState(0)
  const lastSentGrade = useRef<number | null>(null)
  const [watts, setWatts] = useState(150)
  const enabled = !!trainer && 'setSimulation' in trainer && status === 'connected'

  // Failures reject AND reach the store via onControlError; the store drives the alert.
  const swallow = () => {}
  const sendGrade = (value: number) => {
    if (!enabled || value === lastSentGrade.current) return
    lastSentGrade.current = value
    ;(trainer as TrainerDevice).setSimulation(value).catch(swallow)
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
      <label className="control">
        <span>Grade: <strong>{grade.toFixed(1)}%</strong></span>
        <input
          type="range" min={-10} max={20} step={0.5} value={grade} disabled={!enabled}
          aria-label="Grade"
          onChange={(e) => setGrade(Number(e.target.value))}
          onPointerUp={(e) => sendGrade(Number(e.currentTarget.value))}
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
