export const CHUNK_M = 200
export const AHEAD_M = 600
export const BEHIND_M = 200
export const DISPOSE_MARGIN_CHUNKS = 1

export function chunkCount(lengthM: number): number {
  return Math.max(1, Math.ceil(lengthM / CHUNK_M))
}

export function chunkRange(index: number, lengthM: number): { from: number; to: number } {
  return { from: index * CHUNK_M, to: Math.min(lengthM, (index + 1) * CHUNK_M) }
}

export interface ChunkWindow {
  first: number
  last: number
  rider: number
}

/** With `out`, the result is written into it and nothing is allocated. */
export function wantedChunks(distanceM: number, lengthM: number, out: ChunkWindow = { first: 0, last: 0, rider: 0 }): ChunkWindow {
  const d = Number.isFinite(distanceM) ? Math.min(Math.max(distanceM, 0), lengthM) : 0
  const lastIndex = chunkCount(lengthM) - 1
  const last = Math.min(lastIndex, Math.floor(Math.min(lengthM, d + AHEAD_M) / CHUNK_M))
  const first = Math.min(last, Math.floor(Math.max(0, d - BEHIND_M) / CHUNK_M))
  const rider = Math.min(lastIndex, Math.floor(d / CHUNK_M))
  out.first = first
  out.last = last
  out.rider = rider
  return out
}

/** Build the missing wanted chunks (nearest the rider first); dispose only chunks well outside the window, so a boundary doesn't thrash. */
export function diffChunks(live: Iterable<number>, w: ChunkWindow): { build: number[]; dispose: number[] } {
  const liveSet = new Set(live)
  const build: number[] = []
  for (let i = w.first; i <= w.last; i++) if (!liveSet.has(i)) build.push(i)
  build.sort((a, b) => Math.abs(a - w.rider) - Math.abs(b - w.rider) || a - b)
  const dispose = [...liveSet]
    .filter((i) => i < w.first - DISPOSE_MARGIN_CHUNKS || i > w.last + DISPOSE_MARGIN_CHUNKS)
    .toSorted((a, b) => a - b)
  return { build, dispose }
}
