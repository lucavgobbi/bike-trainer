import { useEffect } from 'react'
import { useSettingsStore } from '../state/settingsStore'
import './App.css'
import BrowserNotice from './BrowserNotice'
import ByteInspector from './ByteInspector'
import DevicePanel from './DevicePanel'
import FrameStatsPanel from './FrameStatsPanel'
import LiveDashboard from './LiveDashboard'
import RideControls from './RideControls'
import RideHud from './RideHud'
import RoutePanel, { RouteProfile } from './RoutePanel'
import SettingsPanel from './SettingsPanel'
import SimControls from './SimControls'
import TrainerControls from './TrainerControls'
import WorkoutHud from './WorkoutHud'
import WorkoutPanel from './WorkoutPanel'
import WorldStage from './WorldStage'

export default function App() {
  // Load saved settings once; until this finishes, saving is held back so defaults can't overwrite them.
  useEffect(() => {
    void useSettingsStore.getState().hydrate()
  }, [])
  return (
    <main className="app">
      <h1>Bike Trainer</h1>
      <BrowserNotice />
      <WorldStage>
        <LiveDashboard />
        <RideHud />
        <WorkoutHud />
      </WorldStage>
      <RouteProfile />
      <RideControls />
      <DevicePanel />
      <RoutePanel showProfile={false} />
      <WorkoutPanel />
      <SettingsPanel />
      <TrainerControls />
      <SimControls />
      <FrameStatsPanel />
      <ByteInspector />
    </main>
  )
}
