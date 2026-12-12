import { useEffect, useState } from 'react'
import type { ByteLogEntry } from '../ble/byteLog'
import { useLiveStore } from '../state/liveStore'

const SHOWN = 200

export default function ByteInspector() {
  const log = useLiveStore((s) => s.byteLog)
  const [entries, setEntries] = useState<ByteLogEntry[]>([])
  const [paused, setPaused] = useState(false)
  const [filter, setFilter] = useState('all')

  useEffect(() => {
    if (paused) return
    const refresh = () => setEntries(log.entries())
    refresh()
    // Packets can arrive many times per second; refresh at 4 Hz rather than per packet.
    const id = setInterval(refresh, 250)
    return () => clearInterval(id)
  }, [log, paused])

  const names = [...new Set(entries.map((e) => e.device))]
  const shown = entries.filter((e) => filter === 'all' || e.device === filter).slice(-SHOWN)

  return (
    <details className="panel inspector">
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
        <button onClick={() => { log.clear(); setEntries([]) }}>Clear</button>
      </div>
      <div className="log">
        {shown.length === 0 && <div className="log-empty">No packets yet.</div>}
        {shown.map((e, i) => (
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
