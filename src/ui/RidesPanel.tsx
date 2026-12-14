import { useCallback, useEffect, useState } from 'react'
import { useViewStore } from '../record/viewStore'
import { getRideLibrary, useRideStore } from '../ride/rideStore'
import type { RideMeta } from '../record/types'
import { useSettingsStore } from '../state/settingsStore'
import type { RideLibrary } from '../storage/rideLibrary'
import { exportRide } from './RideSummary'
import { formatDistance, formatDuration } from './units'
import './RideSummary.css'

const durationS = (m: RideMeta) => (m.endT === null ? 0 : (m.endT - m.startT) / 1000)

export default function RidesPanel({ library }: { library?: RideLibrary }) {
  const lib = library ?? getRideLibrary()
  const units = useSettingsStore((s) => s.unitSystem)
  const open = useViewStore((s) => s.open)
  const [rides, setRides] = useState<RideMeta[]>([])
  const [storageOk, setStorageOk] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [confirmId, setConfirmId] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    try {
      setRides((await lib.list()).filter((m) => m.status === 'finished'))
      setStorageOk(true)
    } catch {
      setStorageOk(false)
    }
  }, [lib])

  // Load on mount, and again whenever a ride has finished saving.
  useEffect(() => {
    let live = true
    const load = () =>
      lib.list().then(
        (rows) => {
          if (!live) return
          setRides(rows.filter((m) => m.status === 'finished'))
          setStorageOk(true)
        },
        () => live && setStorageOk(false),
      )
    void load()
    const unsubscribe = useRideStore.subscribe((s, prev) => {
      if (s.savedCount !== prev.savedCount) void load()
    })
    return () => {
      live = false
      unsubscribe()
    }
  }, [lib])

  async function act(rideId: string, what: 'open' | 'export') {
    setError(null)
    try {
      const ride = await lib.load(rideId)
      if (!ride) throw new Error('This ride is no longer stored')
      if (what === 'open') open(ride)
      else await exportRide(ride.meta, ride.samples)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong with this ride')
    }
  }

  async function remove(rideId: string) {
    if (confirmId !== rideId) {
      setConfirmId(rideId)
      return
    }
    setConfirmId(null)
    setError(null)
    try {
      await lib.delete(rideId)
      await refresh()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not delete this ride')
    }
  }

  return (
    <section aria-label="Rides" className="rides">
      <h2>Rides</h2>
      {error && <p role="alert" className="error">{error}</p>}
      {!storageOk && <p className="setting-note">Rides can't be saved in this browser</p>}
      {storageOk && rides.length === 0 && <p className="setting-note">No saved rides yet</p>}
      <ul className="ride-list" aria-label="Ride list">
        {rides.map((m) => (
          <li key={m.id}>
            <span>
              {`${new Date(m.startT).toLocaleString()} · ${m.name} · ${formatDuration(durationS(m))} · ${m.distanceM === undefined ? '—' : formatDistance(m.distanceM, units)}`}
            </span>
            <div className="workout-actions">
              <button type="button" aria-label={`Open ${m.name}`} onClick={() => void act(m.id, 'open')}>Open</button>
              <button type="button" aria-label={`Export ${m.name}`} onClick={() => void act(m.id, 'export')}>Export FIT</button>
              <button type="button" aria-label={`Delete ${m.name}`} onClick={() => void remove(m.id)}>
                {confirmId === m.id ? 'Confirm delete' : 'Delete'}
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}
