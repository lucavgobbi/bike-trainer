import { useState } from 'react'
import { useSettingsStore } from '../state/settingsStore'
import { useWorldEngineStore } from '../state/worldEngineStore'
import { resolveThemeId } from '../world/engine'
import { ENGINES, resolveEngine } from '../world/engines/registry'
import { kgToWeight, weightToKg, weightUnit } from './units'

/** Text field that commits only when the text parses to a finite number. */
function NumberField(props: { label: string; unit: string; value: number; decimals?: number; onCommit(v: number): void }) {
  const [draft, setDraft] = useState<string | null>(null)
  const shown = String(Number(props.value.toFixed(props.decimals ?? 0)))
  return (
    <label className="setting">
      <span>{props.label}</span>
      <input
        type="text"
        inputMode="decimal"
        value={draft ?? shown}
        onChange={(e) => {
          setDraft(e.target.value)
          const v = e.target.value.trim() === '' ? NaN : Number(e.target.value)
          if (Number.isFinite(v)) props.onCommit(v)
        }}
        onBlur={() => setDraft(null)}
      />
      <span className="setting-unit">{props.unit}</span>
    </label>
  )
}

export default function SettingsPanel() {
  const s = useSettingsStore()
  const sys = s.unitSystem
  const { fellBack, webgl, runningId } = useWorldEngineStore()
  const chosen = resolveEngine(s.graphicsEngine)
  const themeOf = (e: typeof chosen) => e.themes.find((t) => t.id === resolveThemeId(e, s.graphicsThemes[e.id])) ?? e.themes[0]
  const chosenTheme = themeOf(chosen)
  // during a fallback the description says what is actually drawing, not what was asked for
  const running = webgl && fellBack && runningId ? resolveEngine(runningId) : chosen
  const runningTheme = themeOf(running)
  return (
    <section aria-label="Settings" className="settings">
      <h2>Settings</h2>
      <NumberField
        label="Rider weight"
        unit={weightUnit(sys)}
        decimals={1}
        value={kgToWeight(s.riderKg, sys)}
        onCommit={(v) => s.update({ riderKg: weightToKg(v, sys) })}
      />
      <NumberField
        label="Bike weight"
        unit={weightUnit(sys)}
        decimals={1}
        value={kgToWeight(s.bikeKg, sys)}
        onCommit={(v) => s.update({ bikeKg: weightToKg(v, sys) })}
      />
      <NumberField label="FTP" unit="W" value={s.ftpW} onCommit={(v) => s.update({ ftpW: v })} />
      <p className="setting-note">FTP sets workout targets.</p>
      <div className="setting" role="group" aria-label="Units">
        <span>Units</span>
        <button type="button" aria-pressed={sys === 'metric'} onClick={() => s.update({ unitSystem: 'metric' })}>Metric</button>
        <button type="button" aria-pressed={sys === 'imperial'} onClick={() => s.update({ unitSystem: 'imperial' })}>Imperial</button>
      </div>
      <label className="setting">
        <span>Trainer difficulty</span>
        <input
          type="range"
          min={0}
          max={100}
          step={5}
          value={s.trainerDifficultyPct}
          onChange={(e) => s.update({ trainerDifficultyPct: Number(e.target.value) })}
        />
        <span className="setting-unit">{s.trainerDifficultyPct}%</span>
      </label>
      <p className="setting-note">Scales the grade sent to the trainer; the avatar still follows the real grade.</p>
      <label className="setting">
        <span>Auto-pause route rides</span>
        <input type="checkbox" checked={s.autoPauseRoute} onChange={(e) => s.update({ autoPauseRoute: e.target.checked })} />
      </label>
      <p className="setting-note">Pauses after 3 s without pedalling and resumes when you start again. Workouts never auto-pause.</p>
      <label className="setting">
        <span>Graphics</span>
        <select value={chosen.id} disabled={!webgl} onChange={(e) => s.update({ graphicsEngine: e.target.value })}>
          {ENGINES.map((e) => (
            <option key={e.id} value={e.id}>{e.name}</option>
          ))}
        </select>
      </label>
      <p className="setting-note">{chosen.description}</p>
      <label className="setting">
        <span>Theme</span>
        <select
          value={chosenTheme.id}
          disabled={!webgl || chosen.themes.length < 2}
          onChange={(e) => s.update({ graphicsThemes: { ...useSettingsStore.getState().graphicsThemes, [chosen.id]: e.target.value } })}
        >
          {chosen.themes.map((t) => (
            <option key={t.id} value={t.id}>{t.name}</option>
          ))}
        </select>
      </label>
      <p className="setting-note">{runningTheme.description}</p>
      {!webgl && <p className="setting-note">3D view unavailable in this browser.</p>}
      {webgl && fellBack && <p role="status" className="setting-note">{chosen.name} graphics couldn't start; using 90s games.</p>}
      {s.storageError && <p role="alert" className="error">{s.storageError}</p>}
    </section>
  )
}
