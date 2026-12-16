import { useEffect, useState } from 'react'
import type { ByteLogEntry } from '../ble/byteLog'
import { useLiveStore } from '../state/liveStore'
import IconButton from './IconButton'

const SHOWN = 200

export default function ByteInspector() {
  const log = useLiveStore((s) => s.byteLog)
  const [entries, setEntries] = useState<ByteLogEntry[]>([])
  const [paused, setPaused] = useState(false)
  const [filter, setFilter] = useState('all')
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (paused || !open) return
    // Refresh only when the log changed, at most 4 Hz (leading edge, then one trailing refresh).
    let timer: ReturnType<typeof setTimeout> | null = null
    let dirty = false
    const refresh = () => {
      dirty = false
      setEntries(log.entries())
      timer = setTimeout(() => {
        timer = null
        if (dirty) refresh()
      }, 250)
    }
    refresh()
    const off = log.onChange(() => {
      if (timer) dirty = true
      else refresh()
    })
    return () => {
      off()
      if (timer) clearTimeout(timer)
    }
  }, [log, paused, open])

  const names = [...new Set(entries.map((e) => e.device))]
  const shown = entries.filter((e) => filter === 'all' || e.device === filter).slice(-SHOWN)

  return (
    <details className="panel inspector" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Byte inspector</summary>
      <div className="inspector-bar">
        <button onClick={() => setPaused((p) => !p)} aria-pressed={paused}>
          {paused ? 'Resume' : 'Pause'}
        </button>
        <label>
          Device{' '}
          <select value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="all">All</option>
            {names.map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
        <IconButton action="remove" confirmText="Clear" label="Clear packet log" onClick={() => { log.clear(); setEntries([]) }} />
      </div>
      <div className="log">
        {shown.length === 0 && <div className="log-empty">No packets yet.</div>}
        {shown.map((e, i) => (
          // oxlint-disable-next-line react/no-array-index-key -- log entries have no id; timestamp + position is stable for an append-only log
          <div className="log-line" key={`${e.t}-${i}`}>
            <span>{new Date(e.t).toISOString().slice(11, 23)}</span>
            <span>{e.device}</span>
            <span>{e.direction === 'in' ? '↓' : '↑'}</span>
            <span>{e.characteristic}</span>
            <span className="hex">{e.hex || '—'}</span>
            <span>{e.decoded ?? ''}</span>
          </div>
        ))}
      </div>
    </details>
  )
}
