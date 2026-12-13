import { useWorldEngineStore } from '../state/worldEngineStore'
import { resolveEngine } from '../world/engines/registry'

/** Dev readout: which engine is drawing and how fast. Nothing while no 3D view is running. */
export default function FrameStatsPanel() {
  const stats = useWorldEngineStore((s) => s.stats)
  if (!stats) return null
  const name = stats.engineId ? resolveEngine(stats.engineId).name : 'none'
  return (
    <p className="frame-stats" aria-label="Frame stats">
      {`Graphics: ${name} · ${Math.round(stats.fps)} fps · worst ${Math.round(stats.worstMs)} ms (last 3 s)`}
    </p>
  )
}
