import { useId } from 'react'
import type { TimelineStep } from '../workout/timeline'
import './WorkoutPanel.css'

const W = 600
const H = 120
const MIN_MAX_PCT = 150

interface Props {
  timeline: TimelineStep[]
  totalS: number
  ftpW: number
  /** Actual power per workout second (NaN = no data); only the first traceLen entries count. */
  trace?: Float32Array
  traceLen?: number
  /** "Now" marker, in workout seconds. */
  nowS?: number
  className?: string
  /** Accessible name; defaults to "Workout chart". */
  label?: string
}

const r = (n: number) => Math.round(n * 100) / 100

function maxTargetPct(timeline: TimelineStep[]): number {
  let max = 0
  for (const { step } of timeline) {
    if (step.kind === 'steady') max = Math.max(max, step.targetPct)
    else if (step.kind === 'ramp') max = Math.max(max, step.fromPct, step.toPct)
  }
  return max
}

/** Target blocks (ramps as trapezoids, free steps hatched), with optional actual power and a "now" line. */
export function WorkoutChart({ timeline, totalS, ftpW, trace, traceLen = 0, nowS, className, label }: Props) {
  const hatchId = useId()
  if (!(totalS > 0) || timeline.length === 0) return null
  const maxPct = Math.max(MIN_MAX_PCT, maxTargetPct(timeline))
  const x = (s: number) => r((s / totalS) * W)
  const y = (pct: number) => r(H - (Math.min(pct, maxPct) / maxPct) * H)

  const shapes = timeline.map((t) => {
    const x0 = x(t.startS)
    const x1 = x(t.endS)
    const step = t.step
    if (step.kind === 'free') {
      return (
        <rect key={t.index} data-step={t.index} data-kind="free" className="wc-free" x={x0} y={0} width={r(x1 - x0)} height={H} fill={`url(#${hatchId})`} />
      )
    }
    const from = step.kind === 'steady' ? step.targetPct : step.fromPct
    const to = step.kind === 'steady' ? step.targetPct : step.toPct
    const d = `M${x0},${H}L${x0},${y(from)}L${x1},${y(to)}L${x1},${H}Z`
    return <path key={t.index} data-step={t.index} data-kind={step.kind} className={`wc-step wc-${step.kind}`} d={d} />
  })

  let tracePath = ''
  if (trace && traceLen > 0 && ftpW > 0) {
    let pen = false
    const n = Math.min(traceLen, trace.length)
    for (let i = 0; i < n; i++) {
      const w = trace[i]
      if (!Number.isFinite(w)) {
        pen = false
        continue
      }
      tracePath += `${pen ? 'L' : 'M'}${x(i + 0.5)},${y((w / ftpW) * 100)}`
      pen = true
    }
  }

  return (
    <svg className={`workout-chart ${className ?? ''}`.trim()} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={label ?? 'Workout chart'}>
      <defs>
        <pattern id={hatchId} width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="8" height="8" className="wc-hatch-bg" />
          <line x1="0" y1="0" x2="0" y2="8" className="wc-hatch-line" />
        </pattern>
      </defs>
      {shapes}
      <line className="wc-ftp" x1={0} x2={W} y1={y(100)} y2={y(100)} />
      {tracePath && <path className="wc-trace" data-testid="power-trace" d={tracePath} />}
      {nowS !== undefined && Number.isFinite(nowS) && (
        <line className="wc-now" data-testid="now-line" x1={x(Math.min(totalS, Math.max(0, nowS)))} x2={x(Math.min(totalS, Math.max(0, nowS)))} y1={0} y2={H} />
      )}
    </svg>
  )
}
