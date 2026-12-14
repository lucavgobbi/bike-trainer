import { useEffect } from 'react'
import { useViewStore } from '../record/viewStore'
import { useRideStore } from '../ride/rideStore'
import { useSettingsStore } from '../state/settingsStore'
import './App.css'
import BrowserNotice from './BrowserNotice'
import ByteInspector from './ByteInspector'
import DevicePanel from './DevicePanel'
import FrameStatsPanel from './FrameStatsPanel'
import LiveDashboard from './LiveDashboard'
import RideControls from './RideControls'
import RideHud from './RideHud'
import RidesPanel from './RidesPanel'
import RideSummary from './RideSummary'
import RoutePanel, { RouteProfile } from './RoutePanel'
import SettingsPanel from './SettingsPanel'
import SimControls from './SimControls'
import TrainerControls from './TrainerControls'
import UnfinishedRideBanner from './UnfinishedRideBanner'
import WorkoutHud from './WorkoutHud'
import WorkoutPanel from './WorkoutPanel'
import WorldStage from './WorldStage'

/** The summary of the ride that just finished, or of a saved ride opened from the list or recovered. */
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
  return <RideSummary key={shown.meta.id} meta={shown.meta} samples={shown.samples} onDone={onDone} />
}

export default function App() {
  // Load saved settings once; until this finishes, saving is held back so defaults can't overwrite them.
  useEffect(() => {
    void useSettingsStore.getState().hydrate()
  }, [])
  return (
    <main className="app">
      <h1>Bike Trainer</h1>
      <BrowserNotice />
      <UnfinishedRideBanner />
      <WorldStage>
        <LiveDashboard />
        <RideHud />
        <WorkoutHud />
      </WorldStage>
      <RouteProfile />
      <RideControls />
      <SummaryHost />
      <DevicePanel />
      <RoutePanel showProfile={false} />
      <WorkoutPanel />
      <RidesPanel />
      <SettingsPanel />
      <TrainerControls />
      <SimControls />
      <FrameStatsPanel />
      <ByteInspector />
    </main>
  )
}
