import { useRideStore } from '../ride/rideStore'
import { useRouteSelection } from '../route/selection'
import { useSettingsStore } from '../state/settingsStore'
import type { HudItemId } from '../storage/settings'
import FrameStatsPanel from './FrameStatsPanel'
import LiveDashboard from './LiveDashboard'
import RideHud from './RideHud'
import { RouteProfile } from './RoutePanel'
import { formatDistance } from './units'
import { useRideMode } from './useRideMode'
import WorkoutHud from './WorkoutHud'
import './Hud.css'

/** The elevation chart with the progress text under it. */
function ElevationItem() {
  const snap = useRideStore((s) => s.snapshot)
  const rideRoute = useRideStore((s) => s.route)
  const selected = useRouteSelection((s) => s.route)
  const system = useSettingsStore((s) => s.unitSystem)
  const route = rideRoute ?? selected
  if (!route) return null
  const pct = route.lengthM > 0 ? Math.round((snap.distanceM / route.lengthM) * 100) : 0
  return (
    <div className="hud-elevation">
      <RouteProfile />
      <p className="setting-note">
        {`${formatDistance(snap.distanceM, system)} of ${formatDistance(route.lengthM, system)} (${pct}%)`}
      </p>
    </div>
  )
}

/** The HUD over the world: items placed by the layout setting, sized by the size setting, minus hidden items. */
export default function Hud() {
  const layout = useSettingsStore((s) => s.hudLayout)
  const size = useSettingsStore((s) => s.hudSize)
  const hudHidden = useSettingsStore((s) => s.hudHidden)
  const showFrameStats = useSettingsStore((s) => s.showFrameStats)
  const isWorkout = useRideMode() === 'workout'

  const hidden = new Set<HudItemId>(hudHidden)
  if (isWorkout) for (const id of ['grade', 'trainerGrade', 'elevation'] as const) hidden.add(id)
  else hidden.add('workout')

  // the same children in the same order for every layout: CSS `order` places them, so a layout change never remounts them
  return (
    <div className={`hud hud--${size} hud--${layout}`}>
      <div className="hud-live" data-region={layout === 'bottom' ? 'bottom' : 'top'}>
        <LiveDashboard hidden={hidden} />
      </div>
      {showFrameStats && (
        <div className="hud-stats">
          <FrameStatsPanel />
        </div>
      )}
      <div className="hud-rest" data-region={layout === 'top' ? 'top' : 'bottom'}>
        <RideHud hidden={hidden} />
      </div>
      <div className="hud-progress" data-region="bottom">
        {!hidden.has('elevation') && <ElevationItem />}
        {!hidden.has('workout') && <WorkoutHud />}
      </div>
    </div>
  )
}
