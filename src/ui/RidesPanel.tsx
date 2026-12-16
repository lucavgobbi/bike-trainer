import { useCallback, useEffect, useState } from 'react'
import { useViewStore } from '../record/viewStore'
import { getRideLibrary, useRideStore } from '../ride/rideStore'
import type { RideMeta } from '../record/types'
import { useSettingsStore } from '../state/settingsStore'
import type { RideLibrary } from '../storage/rideLibrary'
import IconButton from './IconButton'
import { useOptionsStore } from './options/optionsStore'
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
      if (what === 'open') {
        open(ride)
        useOptionsStore.getState().close()
      } else await exportRide(ride.meta, ride.samples)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong with this ride')
    }
  }

  async function remove(rideId: string) {
    setError(null)
    try {
      await lib.delete(rideId)
      await refresh()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not delete this ride')
    }
  }

  const groups: { month: string; rides: RideMeta[] }[] = []
  for (const m of rides) {
    const month = new Date(m.startT).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
    const last = groups[groups.length - 1]
    if (last?.month === month) last.rides.push(m)
    else groups.push({ month, rides: [m] })
  }

  return (
    <section aria-label="Rides" className="rides">
      <h2>Rides</h2>
      {error && <p role="alert" className="error">{error}</p>}
      {!storageOk && <p className="setting-note">Rides can't be saved in this browser</p>}
      {storageOk && rides.length === 0 && <p className="rides-empty">No saved rides yet — finished rides show up here.</p>}
      {groups.map((g) => (
        <div key={g.month} className="ride-month">
          <h3>{g.month}</h3>
          <ul className="ride-list" aria-label={`Rides in ${g.month}`}>
            {g.rides.map((m) => (
              <li key={m.id} className="ride-row">
                <div className="ride-main">
                  <span className="ride-name">{m.name}</span>
                  <span className="ride-sub">
                    {new Date(m.startT).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                    <span className="ride-tag">{m.mode === 'workout' ? 'Workout' : 'Route'}</span>
                  </span>
                </div>
                <dl className="ride-stats">
                  <div>
                    <dt>Time</dt>
                    <dd>{formatDuration(durationS(m))}</dd>
                  </div>
                  <div>
                    <dt>Distance</dt>
                    <dd>{m.distanceM === undefined ? '—' : formatDistance(m.distanceM, units)}</dd>
                  </div>
                </dl>
                <div className="ride-actions">
                  <button type="button" aria-label={`Open ${m.name}`} onClick={() => void act(m.id, 'open')}>Open</button>
                  <button type="button" aria-label={`Export ${m.name}`} onClick={() => void act(m.id, 'export')}>Export FIT</button>
                  <IconButton action="remove" label={`Delete ride ${m.name}`} onClick={() => void remove(m.id)} />
                </div>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  )
}
