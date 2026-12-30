import { describe, expect, it } from 'vitest'
import { chunkCount, diffChunks, wantedChunks } from './chunks'
import { ChunkWindow } from './chunkWindow'
import { range } from './testPaths.test-util'

/** Runs a step the way the core does and returns copies (the result object is reused). */
function step(w: ChunkWindow, d: number, max = Infinity) {
  const r = w.step(d, max)
  return { add: [...r.add], remove: [...r.remove] }
}
const live = (w: ChunkWindow) => [...w.live].toSorted((a, b) => a - b)

describe('ChunkWindow', () => {
  it('fills the first window nearest first', () => {
    const w = new ChunkWindow(4000)
    expect(step(w, 0)).toEqual({ add: [0, 1, 2, 3], remove: [] })
    expect(live(w)).toEqual([0, 1, 2, 3])
  })

  it('rides the whole route with a bounded live set', () => {
    const w = new ChunkWindow(4000)
    let added = 0
    let removed = 0
    for (let d = 0; d <= 4000; d += 5) {
      const s = step(w, d)
      added += s.add.length
      removed += s.remove.length
      const want = wantedChunks(d, 4000)
      for (const i of w.live) {
        expect(i).toBeGreaterThanOrEqual(want.first - 1)
        expect(i).toBeLessThanOrEqual(want.last + 1)
      }
      expect(w.live.size).toBeLessThanOrEqual(7)
    }
    expect(added).toBe(chunkCount(4000))
    expect(added).toBe(removed + w.live.size)
  })

  it('limits adds per step, nearest first', () => {
    const w = new ChunkWindow(4000)
    expect(step(w, 0, 1).add).toEqual([0])
    expect(step(w, 0, 1).add).toEqual([1])
    expect(step(w, 0, 1).add).toEqual([2])
    expect(step(w, 0, 1).add).toEqual([3])
    expect(step(w, 0, 1).add).toEqual([])
    expect(live(w)).toEqual([0, 1, 2, 3])
  })

  it('handles jumping back', () => {
    const w = new ChunkWindow(4000)
    step(w, 3900)
    step(w, 0)
    expect(live(w)).toEqual([0, 1, 2, 3])
  })

  it('does not thrash at a boundary', () => {
    const w = new ChunkWindow(4000)
    step(w, 399)
    let changes = 0
    for (let i = 0; i < 100; i++) {
      const s = step(w, i % 2 === 0 ? 401 : 399)
      changes += s.add.length + s.remove.length
    }
    expect(changes).toBe(1) // one chunk added at 401, nothing removed
    expect(w.live.size).toBe(6)
  })

  it('builds one chunk for a 100 m route wherever the rider is', () => {
    const w = new ChunkWindow(100)
    for (const d of [-5, NaN, 1e9, 50]) step(w, d)
    expect(live(w)).toEqual([0])
  })

  it('clear() forgets everything', () => {
    const w = new ChunkWindow(4000)
    step(w, 0)
    w.clear()
    expect(w.live.size).toBe(0)
    expect(step(w, 0).add).toEqual([0, 1, 2, 3])
  })

  it('reuses its result and arrays', () => {
    const w = new ChunkWindow(4000)
    const a = w.step(0, 1)
    const addArray = a.add
    const b = w.step(0, 1)
    expect(b).toBe(a)
    expect(b.add).toBe(addArray)
  })

  it('matches wantedChunks + diffChunks on a long random ride', () => {
    const lengthM = 4000
    const w = new ChunkWindow(lengthM)
    const reference = new Set<number>()
    let d = 0
    let seed = 7
    const rand = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296
    for (let i = 0; i < 2000; i++) {
      d = rand() < 0.05 ? rand() * lengthM : d + rand() * 8
      const diff = diffChunks(reference, wantedChunks(d, lengthM))
      for (const x of diff.dispose) reference.delete(x)
      for (const x of diff.build) reference.add(x)
      const s = step(w, d)
      expect(s.remove).toEqual(diff.dispose)
      expect(s.add).toEqual(diff.build)
      expect(live(w)).toEqual([...reference].toSorted((a, b) => a - b))
    }
  })

  it('keeps the chunks whose road trims a visible chunk, and drops them once they no longer matter', () => {
    const w = new ChunkWindow(4000, range(20).map((i) => (i === 1 ? [15] : [])))
    expect(step(w, 0)).toEqual({ add: [0, 1, 2, 3, 15], remove: [] })
    step(w, 400) // chunk 1 is still wanted
    expect(live(w)).toContain(15)
    step(w, 650) // chunk 1 is in the margin: no thrashing
    expect(live(w)).toContain(15)
    expect(step(w, 850).remove).toContain(15)
  })
})
