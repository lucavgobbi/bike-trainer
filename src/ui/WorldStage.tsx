import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useSettingsStore } from '../state/settingsStore'
import { useWorldEngineStore } from '../state/worldEngineStore'
import { useRideStore } from '../ride/rideStore'
import { useRouteSelection } from '../route/selection'
import { createStoreSource } from '../world/storeSource'
import { isWebGlAvailable } from '../world/webgl'
import { FALLBACK_ENGINE_ID, resolveEngine } from '../world/engines/registry'
import type { WorldCoreHandle, WorldStatus } from '../world/worldCore'
import './WorldStage.css'

/** How long to wait for the saved settings before drawing with the defaults (storage can be blocked by another tab). */
export const SETTINGS_WAIT_MS = 1500

const UNAVAILABLE =
  "3D view unavailable: this browser has WebGL turned off or doesn't support it. Everything else works, including the route profile."

/** One import for every mount (StrictMode mounts twice); a failed import is forgotten so a retry can try again. */
let worldModule: Promise<typeof import('../world/worldCore')> | null = null
function loadWorld() {
  worldModule ??= import('../world/worldCore').catch((e: unknown) => {
    worldModule = null
    throw e
  })
  return worldModule
}

/**
 * The 16:9 3D stage with the live metrics and ride HUD overlaid on it. The children sit in the same place in the
 * tree whether or not the stage is shown (only class names change), so they never remount. The 3D code (three.js) is
 * a lazy chunk, loaded only when WebGL works and a route exists.
 */
export default function WorldStage({ children }: { children: ReactNode }) {
  const rideRoute = useRideStore((s) => s.route)
  const selected = useRouteSelection((s) => s.route)
  const route = rideRoute ?? selected
  const hasRoute = route !== null
  const [webgl] = useState(() => isWebGlAvailable())
  const [shown, setShown] = useState(true)
  const [failed, setFailed] = useState(false)
  const [lost, setLost] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)
  const viewRef = useRef<WorldCoreHandle | null>(null)
  const routeRef = useRef(route)
  const graphicsEngine = useSettingsStore((s) => s.graphicsEngine)
  const engineIdRef = useRef(graphicsEngine)
  // the remembered theme of the engine that will actually run (an unknown engine id resolves to the default engine)
  const themeId = useSettingsStore((s) => s.graphicsThemes[resolveEngine(s.graphicsEngine).id])
  const themeIdRef = useRef(themeId)

  // Wait for the saved Graphics choice: creating the core first would start the default and then switch.
  const hydrated = useSettingsStore((s) => s.hydrated)
  const [waited, setWaited] = useState(false)
  useEffect(() => {
    if (hydrated) return
    const timer = setTimeout(() => setWaited(true), SETTINGS_WAIT_MS)
    return () => clearTimeout(timer)
  }, [hydrated])
  const wantView = webgl && (hydrated || waited) && shown && hasRoute && !failed

  useEffect(() => {
    if (!wantView) return
    const container = containerRef.current
    if (!container) return
    let cancelled = false
    let view: WorldCoreHandle | null = null
    setLost(false)
    loadWorld()
      .then(({ createWorldCore }) => {
        if (cancelled) return // unmounted (or StrictMode's first mount) before the import finished
        const onStatus = (s: WorldStatus) => {
          if (cancelled) return
          if (s === 'error') setFailed(true)
          else setLost(s === 'context-lost')
        }
        view = createWorldCore({
          container,
          source: createStoreSource(),
          engine: resolveEngine(engineIdRef.current),
          themeId: themeIdRef.current,
          themeFor: (id) => useSettingsStore.getState().graphicsThemes[id],
          fallback: resolveEngine(FALLBACK_ENGINE_ID),
          onStatus,
          onEngine: (runningId, fellBack) => {
            if (!cancelled) useWorldEngineStore.setState({ runningId, fellBack, stats: null }) // new engine, new numbers
          },
          onStats: (s) => {
            if (!cancelled) useWorldEngineStore.setState({ stats: { ...s } }) // the core reuses its object
          },
        })
        viewRef.current = view
        view.setRoute(routeRef.current)
      })
      .catch(() => {
        if (!cancelled) setFailed(true)
      })
    return () => {
      cancelled = true
      view?.dispose()
      viewRef.current = null
      useWorldEngineStore.setState({ runningId: null, fellBack: false, stats: null })
    }
  }, [wantView])

  useLayoutEffect(() => {
    useWorldEngineStore.setState({ webgl })
  }, [webgl])

  useEffect(() => {
    engineIdRef.current = graphicsEngine
    themeIdRef.current = themeId
    viewRef.current?.setEngine(resolveEngine(graphicsEngine), themeId)
  }, [graphicsEngine, themeId])

  useEffect(() => {
    routeRef.current = route
    viewRef.current?.setRoute(route)
  }, [route])

  const active = wantView
  return (
    <>
      <div className={active ? 'world-stage' : 'world-flow'}>
        {active && <div ref={containerRef} className="world-canvas" role="img" aria-label="3D view of the route" />}
        <div className="world-overlay">{children}</div>
      </div>
      {!webgl || failed ? <p role="status" className="world-notice">{UNAVAILABLE}</p> : null}
      {active && lost && (
        <p role="status" className="world-notice">3D view paused (graphics context lost). It resumes automatically.</p>
      )}
      {webgl && hasRoute && !failed && (
        <button type="button" className="world-toggle" onClick={() => setShown((v) => !v)}>
          {shown ? 'Hide 3D view' : 'Show 3D view'}
        </button>
      )}
    </>
  )
}
