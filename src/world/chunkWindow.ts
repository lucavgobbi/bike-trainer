import { DISPOSE_MARGIN_CHUNKS, wantedChunks, type ChunkWindow as WantedWindow } from './chunks'

export interface ChunkStep {
  add: number[]
  remove: number[]
}

/**
 * Which chunks exist around the rider. step() says what to add and remove; it reuses its result
 * (valid until the next call) and allocates nothing in steady state.
 */
export class ChunkWindow {
  private readonly lengthM: number
  private readonly liveSet = new Set<number>()
  private readonly wanted: WantedWindow = { first: 0, last: 0, rider: 0 }
  private readonly result: ChunkStep = { add: [], remove: [] }
  private readonly byNearest = (a: number, b: number) => nearest(a, b, this.wanted.rider)

  private readonly neighbours: readonly (readonly number[])[]

  /** `neighbours[i]`: chunks to keep alongside chunk i although they are far away along the route (see chunkNeighbours). */
  constructor(lengthM: number, neighbours: readonly (readonly number[])[] = []) {
    this.lengthM = lengthM
    this.neighbours = neighbours
  }

  private isNeighbour(index: number, first: number, last: number): boolean {
    for (let i = Math.max(0, first); i <= last && i < this.neighbours.length; i++) {
      if (this.neighbours[i].includes(index)) return true
    }
    return false
  }

  get live(): ReadonlySet<number> {
    return this.liveSet
  }

  /**
   * Missing chunks come nearest-first, then the neighbours of the wanted ones, at most `maxAdds` of them; chunks well outside the window are
   * always removed (a boundary does not thrash).
   */
  step(distanceM: number, maxAdds: number): ChunkStep {
    const { add, remove } = this.result
    add.length = 0
    remove.length = 0
    const w = wantedChunks(distanceM, this.lengthM, this.wanted)
    const keepFirst = w.first - DISPOSE_MARGIN_CHUNKS
    const keepLast = w.last + DISPOSE_MARGIN_CHUNKS
    for (const i of this.liveSet) {
      if ((i < keepFirst || i > keepLast) && !this.isNeighbour(i, keepFirst, keepLast)) insertSorted(remove, i, ascending)
    }
    for (const i of remove) this.liveSet.delete(i)
    for (let i = w.first; i <= w.last; i++) if (!this.liveSet.has(i)) insertSorted(add, i, this.byNearest)
    for (let i = w.first; i <= w.last && i < this.neighbours.length; i++) {
      for (const n of this.neighbours[i]) if (!this.liveSet.has(n) && !add.includes(n)) add.push(n)
    }
    if (add.length > maxAdds) add.length = Math.max(0, Math.floor(maxAdds))
    for (const i of add) this.liveSet.add(i)
    return this.result
  }

  clear(): void {
    this.liveSet.clear()
  }
}

const ascending = (a: number, b: number) => a - b
const nearest = (a: number, b: number, rider: number) => Math.abs(a - rider) - Math.abs(b - rider) || a - b

function insertSorted(list: number[], value: number, compare: (a: number, b: number) => number): void {
  let i = list.length
  list.push(value)
  while (i > 0 && compare(list[i - 1], value) > 0) {
    list[i] = list[i - 1]
    i--
  }
  list[i] = value
}
