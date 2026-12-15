import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { routeAt } from '../route/profile'
import type { Route } from '../route/types'
import './ElevationProfile.css'
import { VIEW_WIDTH, buildProfileGeometry } from './profileGeometry'

const VIEW_HEIGHT = 120

interface Props {
  route: Route
  positionM: number | null
  formatDistance(m: number): string
  formatElevation(m: number): string
}

const round2 = (n: number) => Math.round(n * 100) / 100

export function ElevationProfile({ route, positionM, formatDistance, formatElevation }: Props) {
  const clipId = useId()
  const svgRef = useRef<SVGSVGElement>(null)
  // The viewBox follows the real width (1 unit = 1 px), so the chart fills its container edge to edge with no
  // letterboxing and its text and marker are never stretched.
  const [width, setWidth] = useState(VIEW_WIDTH)
  useEffect(() => {
    const el = svgRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(([entry]) => {
      const w = Math.round(entry.contentRect.width)
      if (w > 0) setWidth(w)
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const geo = useMemo(() => buildProfileGeometry(route, { width, height: VIEW_HEIGHT }), [route, width])
  const { line, area } = useMemo(() => {
    const pts = geo.points.map((p) => `${round2(p.x)},${round2(p.y)}`)
    const first = geo.points[0]
    const last = geo.points[geo.points.length - 1]
    return {
      line: `M${pts.join('L')}`,
      area: `M${round2(first.x)},${VIEW_HEIGHT}L${pts.join('L')}L${round2(last.x)},${VIEW_HEIGHT}Z`,
    }
  }, [geo])

  const marker =
    positionM === null
      ? null
      : { x: round2(geo.xOf(positionM)), y: round2(geo.yOf(routeAt(route, positionM).eleM)) }

  return (
    <svg
      ref={svgRef}
      className="elevation-profile"
      viewBox={`0 0 ${width} ${VIEW_HEIGHT}`}
      role="img"
      aria-label="Elevation profile"
    >
      <defs>
        <clipPath id={clipId}>
          <rect x={0} y={0} width={marker?.x ?? 0} height={VIEW_HEIGHT} />
        </clipPath>
      </defs>
      <path className="ep-area" d={area} />
      {marker && <path className="ep-ridden" d={area} clipPath={`url(#${clipId})`} />}
      <path className="ep-line" d={line} />
      {marker && <circle className="ep-marker" data-testid="rider-marker" cx={marker.x} cy={marker.y} r={7} />}
      <text x={width - 8} y={VIEW_HEIGHT - 8} textAnchor="end">{formatDistance(route.lengthM)}</text>
      <text x={8} y={18}>{`max ${formatElevation(route.maxEleM)}`}</text>
      <text x={8} y={VIEW_HEIGHT - 8}>{`min ${formatElevation(route.minEleM)}`}</text>
    </svg>
  )
}
