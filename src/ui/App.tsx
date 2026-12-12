import './App.css'
import BrowserNotice from './BrowserNotice'
import ByteInspector from './ByteInspector'
import DevicePanel from './DevicePanel'
import LiveDashboard from './LiveDashboard'
import SettingsPanel from './SettingsPanel'
import SimControls from './SimControls'
import TrainerControls from './TrainerControls'

export default function App() {
  return (
    <main className="app">
      <h1>Bike Trainer</h1>
      <BrowserNotice />
      <LiveDashboard />
      <DevicePanel />
      <TrainerControls />
      <SimControls />
      <SettingsPanel />
      <ByteInspector />
    </main>
  )
}
