import { useCallback, useEffect, useMemo, useState, type ChangeEvent } from 'react'
import { useRideStore } from '../ride/rideStore'
import { useRouteSelection } from '../route/selection'
import { useSettingsStore } from '../state/settingsStore'
import { StorageError } from '../storage/idb'
import { WorkoutLibrary } from '../storage/workoutLibrary'
import { BUILT_IN_WORKOUTS } from '../workout/builtins'
import { flatten, totalDurationS } from '../workout/timeline'
import type { Workout } from '../workout/types'
import { parseZwo, ZwoError } from '../workout/zwo'
import IconButton from './IconButton'
import { UploadIcon } from './icons'
import Modal from './Modal'
import { formatDuration } from './units'
import WorkoutEditor from './WorkoutEditor'
import { WorkoutChart } from './WorkoutChart'
import './WorkoutPanel.css'

let defaultLibrary: WorkoutLibrary | null = null
const getDefaultLibrary = () => (defaultLibrary ??= new WorkoutLibrary())

const NO_STORAGE = "Workouts can't be saved in this browser"
const messageOf = (e: unknown) =>
  e instanceof ZwoError || e instanceof StorageError ? e.message : 'Something went wrong with this workout'

const BLANK: Workout = { id: '', name: 'New workout', blocks: [{ kind: 'steady', durationS: 600, targetPct: 75 }] }

function MiniChart({ workout, ftpW }: { workout: Workout; ftpW: number }) {
  const timeline = useMemo(() => flatten(workout), [workout])
  return <WorkoutChart timeline={timeline} totalS={totalDurationS(workout)} ftpW={ftpW} label={`Chart of ${workout.name}`} />
}

export default function WorkoutPanel({ library }: { library?: WorkoutLibrary }) {
  const lib = library ?? getDefaultLibrary()
  const ftpW = useSettingsStore((s) => s.ftpW)
  const selectedId = useRouteSelection((s) => s.workout?.id ?? null)
  const selectedName = useRouteSelection((s) => s.workout?.name ?? null)
  const selectWorkout =useRouteSelection((s) => s.selectWorkout)
  const rideActive = useRideStore((s) => s.snapshot.status === 'riding' || s.snapshot.status === 'paused')
  const [saved, setSaved] = useState<Workout[]>([])
  const [storageOk, setStorageOk] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [editing, setEditing] = useState<Workout | null>(null)

  const refresh = useCallback(async () => {
    try {
      setSaved(await lib.list())
      setStorageOk(true)
    } catch {
      setStorageOk(false)
    }
  }, [lib])

  useEffect(() => {
    let live = true
    lib.list().then(
      (rows) => {
        if (!live) return
        setSaved(rows)
        setStorageOk(true)
      },
      () => live && setStorageOk(false),
    )
    return () => {
      live = false
    }
  }, [lib])

  const report = (e: unknown) => {
    setNotice(null)
    setError(messageOf(e))
  }

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const input = e.currentTarget
    const file = input.files?.[0]
    if (!file) return
    setError(null)
    setNotice(null)
    try {
      const { workout, ignored } = parseZwo(await file.text(), crypto.randomUUID())
      await lib.save(workout)
      await refresh()
      setNotice(ignored > 0 ? `Imported · ignored ${ignored} element${ignored === 1 ? '' : 's'}` : 'Imported')
    } catch (err) {
      report(err)
    } finally {
      input.value = ''
    }
  }

  async function duplicate(w: Workout) {
    setError(null)
    setNotice(null)
    try {
      const copy: Workout = { id: crypto.randomUUID(), name: `${w.name} (copy)`, blocks: structuredClone(w.blocks) }
      await lib.save(copy)
      await refresh()
    } catch (err) {
      report(err)
    }
  }

  async function remove(w: Workout) {
    try {
      await lib.delete(w.id)
      if (selectedId === w.id) selectWorkout(null)
      await refresh()
    } catch (err) {
      report(err)
    }
  }

  async function save(w: Workout) {
    setError(null)
    setNotice(null)
    try {
      const stored: Workout = { ...w, id: w.id || crypto.randomUUID() }
      await lib.save(stored)
      // The selection holds its own copy: re-select so Start rides the edited version.
      if (stored.id === selectedId) selectWorkout(stored)
      setEditing(null)
      await refresh()
    } catch (err) {
      report(err)
    }
  }

  const row = (w: Workout, builtIn: boolean) => (
    <li key={w.id}>
      <div className="workout-meta">
        <span>{`${w.name} · ${formatDuration(totalDurationS(w))}`}</span>
        <div className="workout-actions">
          <button type="button" aria-label={`Select ${w.name}`} disabled={rideActive} onClick={() => selectWorkout(w)}>Select</button>
          {builtIn ? (
            <button type="button" aria-label={`Duplicate ${w.name}`} disabled={rideActive || !storageOk} onClick={() => void duplicate(w)}>Duplicate</button>
          ) : (
            <>
              <button type="button" aria-label={`Edit ${w.name}`} disabled={rideActive} onClick={() => setEditing(structuredClone(w))}>Edit</button>
              <IconButton action="remove" confirm label={`Delete workout ${w.name}`} disabled={rideActive} onClick={() => void remove(w)} />
            </>
          )}
        </div>
      </div>
      <div className="workout-chart-mini"><MiniChart workout={w} ftpW={ftpW} /></div>
    </li>
  )

  return (
    <section aria-label="Workouts" className="workouts">
      <h2>Workouts</h2>
      <div className="route-actions">
        <label className="icon-btn icon-btn--upload" title="Import .zwo workout">
          <UploadIcon />
          <input type="file" accept=".zwo" aria-label="Import .zwo workout" onChange={onFile} disabled={rideActive || !storageOk || editing !== null} />
        </label>
        <IconButton action="add" label="New workout" disabled={rideActive || !storageOk || editing !== null} onClick={() => setEditing(structuredClone(BLANK))} />
      </div>
      {error && <p role="alert" className="error">{error}</p>}
      {notice && <p role="status" className="workout-notice">{notice}</p>}
      {!storageOk && <p className="setting-note">{NO_STORAGE}</p>}
      <ul className="workout-list" aria-label="Workout list">
        {BUILT_IN_WORKOUTS.map((w) => row(w, true))}
        {saved.map((w) => row(w, false))}
      </ul>
      {rideActive && <p className="setting-note">Stop the ride to change workouts</p>}
      <Modal label="Workout editor" open={editing !== null} onClose={() => setEditing(null)}>
        {editing && (
          <WorkoutEditor key={editing.id || 'new'} initial={editing} ftpW={ftpW} onSave={(w) => void save(w)} onCancel={() => setEditing(null)} />
        )}
      </Modal>
      {selectedName !== null && <p>Selected: <strong>{selectedName}</strong></p>}
    </section>
  )
}
