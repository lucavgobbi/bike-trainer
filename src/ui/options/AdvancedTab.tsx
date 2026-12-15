import { useSettingsStore } from '../../state/settingsStore'
import ByteInspector from '../ByteInspector'
import TrainerControls from '../TrainerControls'

export default function AdvancedTab() {
  const showByteInspector = useSettingsStore((s) => s.showByteInspector)
  const showFrameStats = useSettingsStore((s) => s.showFrameStats)
  const update = useSettingsStore((s) => s.update)
  return (
    <>
      <section aria-label="Advanced settings" className="settings">
        <h2>Advanced</h2>
        <label className="setting">
          <span>Byte inspector</span>
          <input type="checkbox" checked={showByteInspector} onChange={(e) => update({ showByteInspector: e.target.checked })} />
        </label>
        <label className="setting">
          <span>FPS display</span>
          <input type="checkbox" checked={showFrameStats} onChange={(e) => update({ showFrameStats: e.target.checked })} />
        </label>
      </section>
      {showByteInspector && <ByteInspector />}
      <TrainerControls />
    </>
  )
}
