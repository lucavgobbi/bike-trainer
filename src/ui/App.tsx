import './App.css'
import BrowserNotice from './BrowserNotice'
import ByteInspector from './ByteInspector'
import DevicePanel from './DevicePanel'
import LiveDashboard from './LiveDashboard'
import RideControls from './RideControls'
import RideHud from './RideHud'
import RoutePanel, { RouteProfile } from './RoutePanel'
import SettingsPanel from './SettingsPanel'
import SimControls from './SimControls'
import TrainerControls from './TrainerControls'

export default function App() {
  return (
    <main className="app">
      <h1>Bike Trainer</h1>
      <BrowserNotice />
      <LiveDashboard />
      <RideHud />
      <RouteProfile />
      <RideControls />
      <DevicePanel />
      <RoutePanel showProfile={false} />
      <SettingsPanel />
      <TrainerControls />
      <SimControls />
      <ByteInspector />
    </main>
  )
}
