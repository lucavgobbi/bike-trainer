/** Tiny typed event emitter: `on` returns an unsubscribe function. */
export class Emitter<T> {
  private listeners = new Set<(v: T) => void>()

  on(cb: (v: T) => void): () => void {
    this.listeners.add(cb)
    return () => {
      this.listeners.delete(cb)
    }
  }

  emit(v: T): void {
    for (const cb of [...this.listeners]) cb(v)
  }
}
