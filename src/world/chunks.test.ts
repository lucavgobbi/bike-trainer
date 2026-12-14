import { describe, expect, it } from 'vitest'
import { chunkCount, chunkRange, diffChunks, wantedChunks, type ChunkWindow } from './chunks'

describe('wantedChunks', () => {
  const cases: [number, number, [number, number, number]][] = [
    [0, 4000, [0, 3, 0]],
    [1000, 4000, [4, 8, 5]],
    [3900, 4000, [18, 19, 19]],
    [4000, 4000, [19, 19, 19]],
    [0, 150, [0, 0, 0]],
    [399.9, 4000, [0, 4, 1]],
    [401, 4000, [1, 5, 2]],
    [-5, 4000, [0, 3, 0]],
    [NaN, 4000, [0, 3, 0]],
  ]
  it.each(cases)('d=%s length=%s', (d, length, [first, last, rider]) => {
    expect(wantedChunks(d, length)).toEqual({ first, last, rider })
  })
})

describe('chunkCount / chunkRange', () => {
  it('counts chunks', () => {
    expect(chunkCount(4000)).toBe(20)
    expect(chunkCount(4000.1)).toBe(21)
    expect(chunkCount(150)).toBe(1)
    expect(chunkCount(0)).toBe(1)
  })
  it('ranges are clamped to the route length', () => {
    expect(chunkRange(19, 4000)).toEqual({ from: 3800, to: 4000 })
    expect(chunkRange(20, 4010)).toEqual({ from: 4000, to: 4010 })
    expect(chunkRange(0, 100)).toEqual({ from: 0, to: 100 })
  })
})

describe('diffChunks', () => {
  it('builds missing chunks and keeps the margin', () => {
    expect(diffChunks([3, 4, 5, 6, 7], { first: 5, last: 9, rider: 6 })).toEqual({ build: [8, 9], dispose: [3] })
  })
  it('builds nearest the rider first', () => {
    expect(diffChunks([0, 1, 2, 3], { first: 4, last: 8, rider: 5 })).toEqual({ build: [5, 4, 6, 7, 8], dispose: [0, 1, 2] })
  })
  it('handles empty and exact sets', () => {
    const w: ChunkWindow = { first: 2, last: 4, rider: 3 }
    expect(diffChunks([], w).build.toSorted()).toEqual([2, 3, 4])
    expect(diffChunks([2, 3, 4], w)).toEqual({ build: [], dispose: [] })
  })
  it('does not thrash around a chunk boundary', () => {
    const live = new Set<number>()
    let builds = 0
    let disposes = 0
    for (let k = 0; k < 100; k++) {
      const d = k % 2 === 0 ? 399 : 401
      const diff = diffChunks(live, wantedChunks(d, 4000))
      for (const i of diff.build) live.add(i)
      for (const i of diff.dispose) live.delete(i)
      builds += diff.build.length
      disposes += diff.dispose.length
    }
    expect(builds).toBe(6)
    expect(disposes).toBe(0)
  })
})
