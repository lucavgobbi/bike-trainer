import { useMemo, useRef, useState, type MutableRefObject } from 'react'
import { flatten, totalDurationS, validateWorkout } from '../workout/timeline'
import type { Block, Step, Workout } from '../workout/types'
import { formatDuration } from './units'
import { WorkoutChart } from './WorkoutChart'
import './WorkoutPanel.css'

/** Editor-side copies carry a stable key so a row keeps its typing state when reordered. */
type KStep = Step & { key: string }
type KBlock = KStep | { kind: 'repeat'; key: string; count: number; steps: KStep[] }

let nextKey = 0
const newKey = () => `k${nextKey++}`

const withKey = (s: Step): KStep => ({ ...s, key: newKey() })
const toKeyed = (b: Block): KBlock =>
  b.kind === 'repeat' ? { kind: 'repeat', key: newKey(), count: b.count, steps: b.steps.map(withKey) } : withKey(b)

function stripStep(s: KStep): Step {
  switch (s.kind) {
    case 'steady':
      return { kind: 'steady', durationS: s.durationS, targetPct: s.targetPct }
    case 'ramp':
      return { kind: 'ramp', durationS: s.durationS, fromPct: s.fromPct, toPct: s.toPct }
    case 'free':
      return { kind: 'free', durationS: s.durationS }
  }
}
const strip = (b: KBlock): Block =>
  b.kind === 'repeat' ? { kind: 'repeat', count: b.count, steps: b.steps.map(stripStep) } : stripStep(b)

function move<T>(list: T[], from: number, to: number): T[] {
  if (to < 0 || to >= list.length || from === to) return list
  const next = list.slice()
  const [item] = next.splice(from, 1)
  next.splice(to, 0, item)
  return next
}

const formatMmSs = (s: number) => (Number.isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}` : '')

/** "m:ss" (or plain seconds); anything else is NaN so validation flags it. */
export function parseMmSs(text: string): number {
  const t = text.trim()
  const colon = /^(\d+):([0-5]?\d)$/.exec(t)
  if (colon) return Number(colon[1]) * 60 + Number(colon[2])
  return /^\d+$/.test(t) ? Number(t) : NaN
}

const parsePlain = (text: string) => (text.trim() === '' ? NaN : Number(text))

/** A text input that keeps what the user types and reports the parsed value (NaN when unparsable). */
function Field(props: {
  label: string
  value: number
  format(n: number): string
  parse(t: string): number
  onChange(n: number): void
  placeholder?: string
}) {
  const [text, setText] = useState(() => props.format(props.value))
  return (
    <input
      type="text"
      inputMode="numeric"
      aria-label={props.label}
      placeholder={props.placeholder}
      value={text}
      onChange={(e) => {
        setText(e.target.value)
        props.onChange(props.parse(e.target.value))
      }}
    />
  )
}

const plain = (n: number) => (Number.isFinite(n) ? String(n) : '')
const watts = (pct: number, ftpW: number) => (Number.isFinite(pct) ? `= ${Math.round((pct * ftpW) / 100)} W` : '')

type Drag = { scope: string; index: number } | null

interface RowProps {
  step: KStep
  label: string
  ftpW: number
  index: number
  count: number
  scope: string
  drag: MutableRefObject<Drag>
  onChange(s: KStep): void
  onMove(from: number, to: number): void
  onDelete(): void
}

function StepRow({ step, label, ftpW, index, count, scope, drag, onChange, onMove, onDelete }: RowProps) {
  return (
    <div
      className="editor-row"
      draggable
      onDragStart={() => (drag.current = { scope, index })}
      onDragOver={(e) => {
        // A row handles its own scope only; a different scope is not a drop target (and must not bubble to one).
        e.stopPropagation()
        if (drag.current?.scope === scope) e.preventDefault()
      }}
      onDrop={(e) => {
        e.stopPropagation()
        if (drag.current?.scope !== scope) return
        e.preventDefault()
        onMove(drag.current.index, index)
        drag.current = null
      }}
      onDragEnd={() => (drag.current = null)}
    >
      <span className="editor-kind">{step.kind === 'steady' ? 'Steady' : step.kind === 'ramp' ? 'Ramp' : 'Free'}</span>
      <Field label={`${label} duration`} placeholder="m:ss" value={step.durationS} format={formatMmSs} parse={parseMmSs} onChange={(n) => onChange({ ...step, durationS: n })} />
      {step.kind === 'steady' && (
        <>
          <Field label={`${label} target % FTP`} value={step.targetPct} format={plain} parse={parsePlain} onChange={(n) => onChange({ ...step, targetPct: n })} />
          <span className="editor-watts">{watts(step.targetPct, ftpW)}</span>
        </>
      )}
      {step.kind === 'ramp' && (
        <>
          <Field label={`${label} from % FTP`} value={step.fromPct} format={plain} parse={parsePlain} onChange={(n) => onChange({ ...step, fromPct: n })} />
          <span className="editor-watts">{watts(step.fromPct, ftpW)}</span>
          <Field label={`${label} to % FTP`} value={step.toPct} format={plain} parse={parsePlain} onChange={(n) => onChange({ ...step, toPct: n })} />
          <span className="editor-watts">{watts(step.toPct, ftpW)}</span>
        </>
      )}
      <button type="button" aria-label={`Move ${label} up`} disabled={index === 0} onClick={() => onMove(index, index - 1)}>↑</button>
      <button type="button" aria-label={`Move ${label} down`} disabled={index === count - 1} onClick={() => onMove(index, index + 1)}>↓</button>
      <button type="button" aria-label={`Delete ${label}`} onClick={onDelete}>Delete</button>
    </div>
  )
}

const blankStep = (kind: 'steady' | 'ramp' | 'free'): KStep =>
  kind === 'steady'
    ? { key: newKey(), kind, durationS: 300, targetPct: 75 }
    : kind === 'ramp'
      ? { key: newKey(), kind, durationS: 300, fromPct: 50, toPct: 100 }
      : { key: newKey(), kind, durationS: 300 }

interface Props {
  initial: Workout
  ftpW: number
  onSave(w: Workout): void
  onCancel(): void
}

export default function WorkoutEditor({ initial, ftpW, onSave, onCancel }: Props) {
  const [name, setName] = useState(initial.name)
  const [blocks, setBlocks] = useState<KBlock[]>(() => initial.blocks.map(toKeyed))
  const drag = useRef<Drag>(null)

  const workout = useMemo<Workout>(() => ({ id: initial.id, name: name.trim(), blocks: blocks.map(strip) }), [initial.id, name, blocks])
  const problems = useMemo(() => {
    const p = validateWorkout(workout)
    return workout.name === '' ? ['Give the workout a name', ...p] : p
  }, [workout])
  const valid = problems.length === 0
  const total = totalDurationS(workout)
  // While an edit is invalid the chart keeps showing the last valid workout.
  const lastValid = useRef<{ timeline: ReturnType<typeof flatten>; totalS: number } | null>(null)
  const chart = useMemo(() => (valid ? { timeline: flatten(workout), totalS: total } : null), [valid, workout, total])
  if (chart) lastValid.current = chart
  const shown = chart ?? lastValid.current

  const setBlock = (i: number, b: KBlock) => setBlocks((bs) => bs.map((x, j) => (j === i ? b : x)))
  const setInner = (i: number, j: number, s: KStep) =>
    setBlocks((bs) => bs.map((b, k) => (k === i && b.kind === 'repeat' ? { ...b, steps: b.steps.map((x, m) => (m === j ? s : x)) } : b)))
  const moveInner = (i: number, from: number, to: number) =>
    setBlocks((bs) => bs.map((b, k) => (k === i && b.kind === 'repeat' ? { ...b, steps: move(b.steps, from, to) } : b)))
  const addInner = (i: number, kind: 'steady' | 'ramp') =>
    setBlocks((bs) => bs.map((b, k) => (k === i && b.kind === 'repeat' ? { ...b, steps: [...b.steps, blankStep(kind)] } : b)))
  const deleteInner = (i: number, j: number) =>
    setBlocks((bs) => bs.map((b, k) => (k === i && b.kind === 'repeat' ? { ...b, steps: b.steps.filter((_, m) => m !== j) } : b)))

  return (
    <div className="workout-editor" role="group" aria-label="Workout editor">
      <label className="setting">
        <span>Name</span>
        <input type="text" aria-label="Workout name" style={{ width: '16em' }} value={name} onChange={(e) => setName(e.target.value)} />
      </label>

      <div className="editor-rows">
        {blocks.map((b, i) =>
          b.kind === 'repeat' ? (
            <div
              key={b.key}
              className="editor-repeat"
              role="group"
              aria-label={`Repeat ${i + 1}`}
              draggable
              onDragStart={(e) => {
                if (e.target === e.currentTarget) drag.current = { scope: 'top', index: i }
              }}
              onDragOver={(e) => drag.current?.scope === 'top' && e.preventDefault()}
              onDrop={(e) => {
                if (drag.current?.scope !== 'top') return
                e.preventDefault()
                setBlocks((bs) => move(bs, drag.current!.index, i))
                drag.current = null
              }}
              onDragEnd={() => (drag.current = null)}
            >
              <div className="editor-row">
                <span className="editor-kind">Repeat</span>
                <Field label={`Repeat ${i + 1} count`} value={b.count} format={plain} parse={parsePlain} onChange={(n) => setBlock(i, { ...b, count: n })} />
                <span>×</span>
                <button type="button" aria-label={`Move repeat ${i + 1} up`} disabled={i === 0} onClick={() => setBlocks((bs) => move(bs, i, i - 1))}>↑</button>
                <button type="button" aria-label={`Move repeat ${i + 1} down`} disabled={i === blocks.length - 1} onClick={() => setBlocks((bs) => move(bs, i, i + 1))}>↓</button>
                <button type="button" aria-label={`Delete repeat ${i + 1}`} onClick={() => setBlocks((bs) => bs.filter((_, j) => j !== i))}>Delete</button>
              </div>
              <div className="editor-rows">
                {b.steps.map((s, j) => (
                  <StepRow
                    key={s.key}
                    step={s}
                    label={`repeat ${i + 1} step ${j + 1}`}
                    ftpW={ftpW}
                    index={j}
                    count={b.steps.length}
                    scope={`repeat-${b.key}`}
                    drag={drag}
                    onChange={(x) => setInner(i, j, x)}
                    onMove={(from, to) => moveInner(i, from, to)}
                    onDelete={() => deleteInner(i, j)}
                  />
                ))}
              </div>
              <div className="editor-add">
                <button type="button" onClick={() => addInner(i, 'steady')}>{`Add steady to repeat ${i + 1}`}</button>
                <button type="button" onClick={() => addInner(i, 'ramp')}>{`Add ramp to repeat ${i + 1}`}</button>
              </div>
            </div>
          ) : (
            <StepRow
              key={b.key}
              step={b}
              label={`step ${i + 1}`}
              ftpW={ftpW}
              index={i}
              count={blocks.length}
              scope="top"
              drag={drag}
              onChange={(x) => setBlock(i, x)}
              onMove={(from, to) => setBlocks((bs) => move(bs, from, to))}
              onDelete={() => setBlocks((bs) => bs.filter((_, j) => j !== i))}
            />
          ),
        )}
      </div>

      <div className="editor-add">
        <button type="button" onClick={() => setBlocks((bs) => [...bs, blankStep('steady')])}>Add steady</button>
        <button type="button" onClick={() => setBlocks((bs) => [...bs, blankStep('ramp')])}>Add ramp</button>
        <button type="button" onClick={() => setBlocks((bs) => [...bs, blankStep('free')])}>Add free</button>
        <button
          type="button"
          onClick={() => setBlocks((bs) => [...bs, { kind: 'repeat', key: newKey(), count: 2, steps: [blankStep('steady'), blankStep('steady')] }])}
        >
          Add repeat
        </button>
      </div>

      {shown && <WorkoutChart timeline={shown.timeline} totalS={shown.totalS} ftpW={ftpW} />}
      <p className="editor-total">{`Total ${Number.isFinite(total) ? formatDuration(total) : '—'}`}</p>
      {!valid && (
        <ul className="editor-problems" aria-label="Problems">
          {problems.map((p) => <li key={p}>{p}</li>)}
        </ul>
      )}
      <div className="workout-actions">
        <button type="button" disabled={!valid} onClick={() => onSave(workout)}>Save</button>
        <button type="button" onClick={onCancel}>Cancel</button>
      </div>
    </div>
  )
}
