import { useRef, type KeyboardEvent, type ReactNode } from 'react'
import { useSettingsStore } from '../../state/settingsStore'
import { AboutIcon, AdvancedIcon, DisplayIcon, GeneralIcon, HistoryIcon, InfoIcon, RoutesIcon, SensorsIcon, WorkoutsIcon } from '../icons'
import Modal from '../Modal'
import RidesPanel from '../RidesPanel'
import RoutePanel from '../RoutePanel'
import SettingsPanel from '../SettingsPanel'
import WorkoutPanel from '../WorkoutPanel'
import AboutTab from './AboutTab'
import AdvancedTab from './AdvancedTab'
import DisplayTab from './DisplayTab'
import InfoTab from './InfoTab'
import { OPTIONS_TABS, useOptionsStore, type OptionsTabId } from './optionsStore'
import SensorsTab from './SensorsTab'
import './OptionsDialog.css'

const TAB_ICONS: Record<OptionsTabId, ReactNode> = {
  about: <AboutIcon />,
  info: <InfoIcon />,
  sensors: <SensorsIcon />,
  display: <DisplayIcon />,
  routes: <RoutesIcon />,
  workouts: <WorkoutsIcon />,
  history: <HistoryIcon />,
  general: <GeneralIcon />,
  advanced: <AdvancedIcon />,
}

function TabContent({ tab }: { tab: OptionsTabId }) {
  switch (tab) {
    case 'about':
      return <AboutTab />
    case 'info':
      return <InfoTab />
    case 'sensors':
      return <SensorsTab />
    case 'display':
      return <DisplayTab />
    case 'routes':
      return <RoutePanel showProfile={false} />
    case 'workouts':
      return <WorkoutPanel />
    case 'history':
      return <RidesPanel />
    case 'general':
      return <SettingsPanel />
    case 'advanced':
      return <AdvancedTab />
  }
}

/** Setup lives here, over the world: the ride keeps running underneath. */
export default function OptionsDialog() {
  const open = useOptionsStore((s) => s.open)
  const tab = useOptionsStore((s) => s.tab)
  const storageError = useSettingsStore((s) => s.storageError)
  const tabRefs = useRef<Partial<Record<OptionsTabId, HTMLButtonElement | null>>>({})

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    const at = OPTIONS_TABS.findIndex((t) => t.id === tab)
    const last = OPTIONS_TABS.length - 1
    const next =
      e.key === 'ArrowRight' || e.key === 'ArrowDown' ? (at === last ? 0 : at + 1)
      : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? (at === 0 ? last : at - 1)
      : e.key === 'Home' ? 0
      : e.key === 'End' ? last
      : -1
    if (next < 0) return
    e.preventDefault()
    const id = OPTIONS_TABS[next].id
    useOptionsStore.getState().show(id)
    tabRefs.current[id]?.focus()
  }

  return (
    <Modal label="Options" open={open} onClose={() => useOptionsStore.getState().close()}>
      <div className="options-layout">
      <div className="options-tabs" role="tablist" aria-label="Options sections" aria-orientation="vertical">
        {OPTIONS_TABS.map((t) => (
          <button
            key={t.id}
            ref={(el) => {
              tabRefs.current[t.id] = el
            }}
            type="button"
            role="tab"
            id={`options-tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls="options-panel"
            tabIndex={tab === t.id ? 0 : -1}
            onClick={() => useOptionsStore.getState().show(t.id)}
            onKeyDown={onKeyDown}
          >
            {TAB_ICONS[t.id]}
            <span>{t.label}</span>
          </button>
        ))}
      </div>
      <div className="options-main">
        {storageError && <p role="alert" className="error">{storageError}</p>}
        <div className="options-panel" role="tabpanel" id="options-panel" aria-labelledby={`options-tab-${tab}`}>
          <TabContent tab={tab} />
        </div>
      </div>
      </div>
    </Modal>
  )
}
