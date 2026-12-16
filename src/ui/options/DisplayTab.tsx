import { useSettingsStore } from '../../state/settingsStore'
import { useWorldEngineStore } from '../../state/worldEngineStore'
import { HUD_ITEMS, type HudItemId, type HudLayout, type HudSize } from '../../storage/settings'
import { resolveThemeId } from '../../world/engine'
import { ENGINES, resolveEngine } from '../../world/engines/registry'

const LAYOUTS: readonly { id: HudLayout; label: string }[] = [
  { id: 'top', label: 'All on top' },
  { id: 'bottom', label: 'All on bottom' },
  { id: 'split', label: 'Split' },
]

const SIZES: readonly { id: HudSize; label: string }[] = [
  { id: 'sm', label: 'Small' },
  { id: 'md', label: 'Medium' },
  { id: 'lg', label: 'Large' },
]

const UNITS: readonly { id: 'metric' | 'imperial'; label: string }[] = [
  { id: 'metric', label: 'Metric' },
  { id: 'imperial', label: 'Imperial' },
]

const ITEM_LABELS: Record<HudItemId, string> = {
  power: 'Power',
  cadence: 'Cadence',
  speed: 'Speed',
  heartRate: 'Heart rate',
  grade: 'Grade',
  trainerGrade: 'Trainer grade',
  distance: 'Distance',
  elapsed: 'Elapsed',
  elevation: 'Elevation chart',
  workout: 'Workout panel',
}

function Radios<T extends string>(props: {
  label: string
  options: readonly { id: T; label: string }[]
  value: T
  onChange(v: T): void
}) {
  return (
    <div className="setting radios" role="radiogroup" aria-label={props.label}>
      <span>{props.label}</span>
      {props.options.map((o) => (
        <label key={o.id}>
          <input type="radio" name={props.label} checked={props.value === o.id} onChange={() => props.onChange(o.id)} />
          {o.label}
        </label>
      ))}
    </div>
  )
}

export default function DisplayTab() {
  const s = useSettingsStore()
  const sys = s.unitSystem
  const { fellBack, webgl, runningId } = useWorldEngineStore()
  const chosen = resolveEngine(s.graphicsEngine)
  const themeOf = (e: typeof chosen) => e.themes.find((t) => t.id === resolveThemeId(e, s.graphicsThemes[e.id])) ?? e.themes[0]
  const chosenTheme = themeOf(chosen)
  // during a fallback the description says what is actually drawing, not what was asked for
  const running = webgl && fellBack && runningId ? resolveEngine(runningId) : chosen
  const runningTheme = themeOf(running)

  const toggleItem = (id: HudItemId, shown: boolean) =>
    s.update({ hudHidden: shown ? s.hudHidden.filter((h) => h !== id) : [...s.hudHidden, id] })

  return (
    <section aria-label="Display" className="settings">
      <h2>Display</h2>
      <Radios label="HUD layout" options={LAYOUTS} value={s.hudLayout} onChange={(hudLayout) => s.update({ hudLayout })} />
      <Radios label="HUD size" options={SIZES} value={s.hudSize} onChange={(hudSize) => s.update({ hudSize })} />
      <fieldset className="hud-items">
        <legend>HUD items</legend>
        <ul>
          {HUD_ITEMS.map((id) => (
            <li key={id}>
              <label>
                <input type="checkbox" checked={!s.hudHidden.includes(id)} onChange={(e) => toggleItem(id, e.target.checked)} />
                {ITEM_LABELS[id]}
              </label>
            </li>
          ))}
        </ul>
      </fieldset>
      <p className="setting-note">Items that don't apply to the current ride are hidden automatically.</p>
      <label className="setting">
        <span>3D view</span>
        <input type="checkbox" checked={s.show3d} onChange={(e) => s.update({ show3d: e.target.checked })} />
      </label>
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
      <Radios
        label="Units"
        options={UNITS}
        value={sys}
        onChange={(unitSystem) => s.update({ unitSystem })}
      />
    </section>
  )
}
