import { Emitter } from '../util/emitter'

export interface ByteLogEntry {
  t: number
  device: string
  direction: 'in' | 'out'
  characteristic: string
  hex: string
  decoded?: string
}

/** Ring buffer of the most recent Bluetooth packets, for the byte inspector. */
export class ByteLog {
  private items: ByteLogEntry[] = []
  private changes = new Emitter<void>()

  private readonly capacity: number

  constructor(capacity = 500) {
    this.capacity = capacity
  }

  add(e: ByteLogEntry): void {
    this.items.push(e)
    if (this.items.length > this.capacity) {
      this.items.splice(0, this.items.length - this.capacity)
    }
    this.changes.emit()
  }

  /** Oldest first. */
  entries(): ByteLogEntry[] {
    return [...this.items]
  }

  clear(): void {
    this.items = []
    this.changes.emit()
  }

  onChange(cb: () => void): () => void {
    return this.changes.on(cb)
  }
}
