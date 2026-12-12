import { useId, useMemo } from 'react'
import { routeAt } from '../route/profile'
import type { Route } from '../route/types'
import './ElevationProfile.css'
import { VIEW_HEIGHT, VIEW_WIDTH, buildProfileGeometry } from './profileGeometry'

interface Props {
  route: Route
  positionM: number | null
  formatDistance(m: number): string
  formatElevation(m: number): string
}

const round2 = (n: number) => Math.round(n * 100) / 100

export function ElevationProfile({ route, positionM, formatDistance, formatElevation }: Props) {
  const clipId = useId()
  const geo = useMemo(() => buildProfileGeometry(route), [route])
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
      className="elevation-profile"
      viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}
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
      <text x={VIEW_WIDTH - 8} y={VIEW_HEIGHT - 8} textAnchor="end">{formatDistance(route.lengthM)}</text>
      <text x={8} y={18}>{`max ${formatElevation(route.maxEleM)}`}</text>
      <text x={8} y={VIEW_HEIGHT - 8}>{`min ${formatElevation(route.minEleM)}`}</text>
    </svg>
  )
}
