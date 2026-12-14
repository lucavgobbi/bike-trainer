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
    // oxlint-disable-next-line unicorn/no-useless-spread -- snapshot: a listener may unsubscribe while we iterate
    for (const cb of [...this.listeners]) cb(v)
  }
}
