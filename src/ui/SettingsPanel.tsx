import { useState } from 'react'
import { useSettingsStore } from '../state/settingsStore'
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

/** The General tab: rider and bike weight, FTP and auto-pause. */
export default function SettingsPanel() {
  const s = useSettingsStore()
  const sys = s.unitSystem
  return (
    <section aria-label="General settings" className="settings">
      <h2>General</h2>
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
      <label className="setting">
        <span>Auto-pause route rides</span>
        <input type="checkbox" checked={s.autoPauseRoute} onChange={(e) => s.update({ autoPauseRoute: e.target.checked })} />
      </label>
      <p className="setting-note">Pauses after 3 s without pedalling and resumes when you start again. Workouts never auto-pause.</p>
    </section>
  )
}
