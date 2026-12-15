import { useSettingsStore } from '../../state/settingsStore'
import DevicePanel from '../DevicePanel'
import SimControls from '../SimControls'

export default function SensorsTab() {
  const difficulty = useSettingsStore((s) => s.trainerDifficultyPct)
  const update = useSettingsStore((s) => s.update)
  return (
    <>
      <DevicePanel />
      <section aria-label="Trainer settings" className="settings">
        <label className="setting">
          <span>Trainer difficulty</span>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={difficulty}
            onChange={(e) => update({ trainerDifficultyPct: Number(e.target.value) })}
          />
          <span className="setting-unit">{difficulty}%</span>
        </label>
        <p className="setting-note">Scales the grade sent to the trainer; the avatar still follows the real grade.</p>
      </section>
      <SimControls />
    </>
  )
}
