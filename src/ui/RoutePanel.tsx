import { useCallback, useEffect, useState, type ChangeEvent } from 'react'
import { demoRoutePoints } from '../route/demo'
import { GpxError, parseGpx } from '../route/gpx'
import { useRideStore } from '../ride/rideStore'
import { buildRoute, RouteError } from '../route/profile'
import { useRouteSelection } from '../route/selection'
import { useSettingsStore } from '../state/settingsStore'
import { StorageError } from '../storage/idb'
import { RouteLibrary, type RouteSummary } from '../storage/routeLibrary'
import { ElevationProfile } from './ElevationProfile'
import { formatDistance, formatElevation } from './units'
import { useRideMode } from './useRideMode'

/** The selected route's elevation profile, with the rider marker while a ride exists. */
export function RouteProfile() {
  const selected = useRouteSelection((s) => s.route)
  const rideRoute = useRideStore((s) => s.route)
  const system = useSettingsStore((s) => s.unitSystem)
  const mode = useRideMode()
  const status = useRideStore((s) => s.snapshot.status)
  const distanceM = useRideStore((s) => s.snapshot.distanceM)
  // The ride keeps its own route until reset, whatever is selected meanwhile.
  const riding = status !== 'idle' && rideRoute !== null
  const route = riding ? rideRoute : selected
  // A workout's road is only scenery: no profile.
  if (!route || mode === 'workout') return null
  return (
    <ElevationProfile
      route={route}
      positionM={riding ? distanceM : null}
      formatDistance={(m) => formatDistance(m, system)}
      formatElevation={(m) => formatElevation(m, system)}
    />
  )
}

let defaultLibrary: RouteLibrary | null = null
const getDefaultLibrary = () => (defaultLibrary ??= new RouteLibrary())

const NO_STORAGE = "Routes can't be saved in this browser"

const messageOf = (e: unknown) =>
  e instanceof GpxError || e instanceof RouteError || e instanceof StorageError
    ? e.message
    : 'Something went wrong with this route'

export default function RoutePanel({ library, showProfile = true }: { library?: RouteLibrary; showProfile?: boolean }) {
  const lib = library ?? getDefaultLibrary()
  const system = useSettingsStore((s) => s.unitSystem)
  const selected = useRouteSelection((s) => s.route)
  const select = useRouteSelection((s) => s.select)
  const [routes, setRoutes] = useState<RouteSummary[]>([])
  const [storageOk, setStorageOk] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const rideActive = useRideStore((s) => s.snapshot.status === 'riding' || s.snapshot.status === 'paused')
  const [confirmId, setConfirmId] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    try {
      setRoutes(await lib.list())
      setStorageOk(true)
    } catch {
      setStorageOk(false)
    }
  }, [lib])

  useEffect(() => {
    let live = true
    lib.list().then(
      (list) => {
        if (!live) return
        setRoutes(list)
        setStorageOk(true)
      },
      () => {
        if (live) setStorageOk(false)
      },
    )
    return () => {
      live = false
    }
  }, [lib])

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const input = e.currentTarget
    const file = input.files?.[0]
    if (!file) return
    setError(null)
    try {
      const parsed = parseGpx(await file.text(), file.name.replace(/\.[^.]+$/, ''))
      const route = buildRoute(parsed.name, parsed.points) // validates before anything is stored
      if (storageOk) {
        await lib.add(route.name, parsed.points, { lengthM: route.lengthM, ascentM: route.ascentM })
        await refresh()
      }
      select(route)
    } catch (err) {
      setError(messageOf(err))
    } finally {
      input.value = ''
    }
  }

  async function choose(id: string, name: string) {
    setError(null)
    try {
      const points = await lib.getPoints(id)
      if (!points) throw new StorageError('This route is no longer stored')
      select(buildRoute(name, points))
    } catch (err) {
      setError(messageOf(err))
    }
  }

  async function remove(id: string) {
    if (confirmId !== id) {
      setConfirmId(id)
      return
    }
    setConfirmId(null)
    try {
      await lib.delete(id)
      await refresh()
    } catch (err) {
      setError(messageOf(err))
    }
  }

  return (
    <section aria-label="Routes" className="routes">
      <h2>Route</h2>
      <div className="route-actions">
        <label>
          Load GPX file <input type="file" accept=".gpx" onChange={onFile} disabled={rideActive} />
        </label>
        <button type="button" disabled={rideActive} onClick={() => select(buildRoute('Demo route', demoRoutePoints()))}>
          Ride demo route
        </button>
      </div>
      {error && <p role="alert" className="error">{error}</p>}
      {!storageOk && <p className="setting-note">{NO_STORAGE}</p>}
      {routes.length > 0 && (
        <ul className="route-list">
          {routes.map((r) => (
            <li key={r.id}>
              <span>
                {r.name} · {formatDistance(r.lengthM, system)} · ↑ {formatElevation(r.ascentM, system)}
              </span>
              <button type="button" disabled={rideActive} onClick={() => void choose(r.id, r.name)}>Select</button>
              <button type="button" disabled={rideActive} onClick={() => void remove(r.id)}>
                {confirmId === r.id ? 'Confirm delete' : 'Delete'}
              </button>
            </li>
          ))}
        </ul>
      )}
      {rideActive && <p className="setting-note">Stop the ride to change routes</p>}
      {selected && <p>Selected: <strong>{selected.name}</strong></p>}
      {selected && showProfile && <RouteProfile />}
    </section>
  )
}
