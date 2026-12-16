import { useEffect, useState } from 'react'
import { computeTotals } from '../record/totals'
import type { RideMeta, RideSample } from '../record/types'
import { useViewStore } from '../record/viewStore'
import { getRideLibrary, useRideStore } from '../ride/rideStore'
import type { RideLibrary } from '../storage/rideLibrary'
import IconButton from './IconButton'
import './RideSummary.css'

interface Unfinished {
  meta: RideMeta
  samples: RideSample[]
}

const clock = (t: number) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

export default function UnfinishedRideBanner({ library }: { library?: RideLibrary }) {
  const lib = library ?? getRideLibrary()
  const open = useViewStore((s) => s.open)
  const [rides, setRides] = useState<Unfinished[]>([])
  const [error, setError] = useState<string | null>(null)

  // Once, on app start.
  useEffect(() => {
    let live = true
    void (async () => {
      try {
        const current = useRideStore.getState().recorder?.meta.id
        const metas = (await lib.unfinished()).filter((m) => m.id !== current)
        const loaded = await Promise.all(metas.map((m) => lib.load(m.id)))
        if (live) setRides(loaded.filter((r) => r !== null))
      } catch {
        // No storage: nothing to recover.
      }
    })()
    return () => {
      live = false
    }
  }, [lib])

  // Tells the Rides list to reload.
  const drop = (id: string) => {
    setRides((rs) => rs.filter((r) => r.meta.id !== id))
    useRideStore.setState((s) => ({ savedCount: s.savedCount + 1 }))
  }

  async function save({ meta, samples }: Unfinished) {
    setError(null)
    try {
      const finished: RideMeta = {
        ...meta,
        status: 'finished',
        endT: samples.at(-1)?.t ?? meta.startT,
        distanceM: samples.at(-1)?.distanceM ?? 0,
      }
      await lib.saveMeta(finished)
      drop(meta.id)
      open({ meta: finished, samples })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save this ride')
    }
  }

  async function discard({ meta }: Unfinished) {
    setError(null)
    try {
      await lib.delete(meta.id)
      drop(meta.id)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not discard this ride')
    }
  }

  if (rides.length === 0 && !error) return null
  return (
    <section aria-label="Unfinished rides" className="unfinished-rides">
      {error && <p role="alert" className="error">{error}</p>}
      {rides.map((r) => (
        <div className="unfinished-ride" key={r.meta.id}>
          <span>{`Unfinished ride from ${clock(r.meta.startT)} (${Math.round(computeTotals(r.meta, r.samples).movingS / 60)} min)`}</span>
          <button type="button" onClick={() => void save(r)}>Save</button>
          <IconButton action="remove" confirmText="Discard" label={`Discard unfinished ride from ${clock(r.meta.startT)}`} onClick={() => void discard(r)} />
        </div>
      ))}
    </section>
  )
}
