import { useEffect } from 'react'
import { useViewStore } from '../record/viewStore'
import { useRideStore } from '../ride/rideStore'
import { useSettingsStore } from '../state/settingsStore'
import './App.css'
import BrowserNotice from './BrowserNotice'
import Hud from './Hud'
import { GearIcon } from './icons'
import OptionsDialog from './options/OptionsDialog'
import { useOptionsStore } from './options/optionsStore'
import RideControlsOverlay from './RideControlsOverlay'
import RideSummary from './RideSummary'
import UnfinishedRideBanner from './UnfinishedRideBanner'
import WorldStage from './WorldStage'

/** The summary of the ride that just finished, or of a saved ride opened from the list or recovered, as a card over the world. */
function SummaryHost() {
  const viewed = useViewStore((s) => s.viewed)
  const lastRide = useRideStore((s) => s.lastRide)
  const finished = useRideStore((s) => s.snapshot.status === 'finished')
  const shown = viewed ?? (finished ? lastRide : null)
  if (!shown) return null
  const onDone = () => {
    if (viewed) useViewStore.getState().close()
    else useRideStore.getState().reset()
  }
  return (
    <div className="summary-overlay">
      <div className="summary-card">
        <RideSummary key={shown.meta.id} meta={shown.meta} samples={shown.samples} onDone={onDone} />
      </div>
    </div>
  )
}

export default function App() {
  // Load saved settings once; until this finishes, saving is held back so defaults can't overwrite them.
  useEffect(() => {
    void useSettingsStore.getState().hydrate()
  }, [])
  return (
    <main className="app">
      <div className="banners">
        <BrowserNotice />
        <UnfinishedRideBanner />
      </div>
      <WorldStage>
        <Hud />
      </WorldStage>
      <RideControlsOverlay />
      <button
        type="button"
        className="options-button"
        aria-label="Options"
        title="Options"
        onClick={() => useOptionsStore.getState().show()}
      >
        <GearIcon />
      </button>
      <OptionsDialog />
      <SummaryHost />
    </main>
  )
}
