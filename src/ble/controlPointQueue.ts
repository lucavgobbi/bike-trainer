import { parseControlPointResponse, type ControlPointResponse, type ControlResult } from './ftms'

export class ControlPointError extends Error {
  readonly requestOpCode: number
  readonly result: ControlResult | 'timeout'

  constructor(requestOpCode: number, result: ControlResult | 'timeout') {
    super(`FTMS control point op 0x${requestOpCode.toString(16).padStart(2, '0')}: ${result}`)
    this.name = 'ControlPointError'
    this.requestOpCode = requestOpCode
    this.result = result
  }
}

interface Pending {
  bytes: Uint8Array
  opCode: number
  resolve: (r: ControlPointResponse) => void
  reject: (e: ControlPointError) => void
}

/**
 * One FTMS control point command in flight at a time. A command settles on the response with
 * a matching request op code (success → resolve, anything else → reject) or on timeout; then
 * the next queued command is written.
 */
export class ControlPointQueue {
  private readonly write: (bytes: Uint8Array) => Promise<void>
  private readonly timeoutMs: number
  private queue: Pending[] = []
  private inFlight: Pending | null = null
  private timer: ReturnType<typeof setTimeout> | null = null

  constructor(write: (bytes: Uint8Array) => Promise<void>, timeoutMs = 3000) {
    this.write = write
    this.timeoutMs = timeoutMs
  }

  send(bytes: Uint8Array): Promise<ControlPointResponse> {
    return new Promise((resolve, reject) => {
      this.queue.push({ bytes, opCode: bytes[0], resolve, reject })
      this.pump()
    })
  }

  handleResponse(view: DataView): void {
    const res = parseControlPointResponse(view)
    const cur = this.inFlight
    // Ignore non-responses and late/stray responses for a command that is no longer in flight.
    if (!res || !cur || res.requestOpCode !== cur.opCode) return
    this.settle(cur)
    if (res.result === 'success') cur.resolve(res)
    else cur.reject(new ControlPointError(cur.opCode, res.result))
    this.pump()
  }

  /** Reject the in-flight and all queued commands (used on disconnect). */
  reset(): void {
    const cur = this.inFlight
    const queued = this.queue
    this.queue = []
    if (cur) {
      this.settle(cur)
      cur.reject(new ControlPointError(cur.opCode, 'failed'))
    }
    for (const p of queued) p.reject(new ControlPointError(p.opCode, 'failed'))
  }

  private settle(cur: Pending): void {
    if (this.inFlight === cur) this.inFlight = null
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
  }

  private pump(): void {
    if (this.inFlight) return
    const next = this.queue.shift()
    if (!next) return
    this.inFlight = next
    this.timer = setTimeout(() => {
      if (this.inFlight !== next) return
      this.settle(next)
      next.reject(new ControlPointError(next.opCode, 'timeout'))
      this.pump()
    }, this.timeoutMs)
    let written: Promise<void>
    try {
      written = this.write(next.bytes)
    } catch {
      written = Promise.reject(new Error('write failed'))
    }
    written.catch(() => {
      if (this.inFlight !== next) return
      this.settle(next)
      next.reject(new ControlPointError(next.opCode, 'failed'))
      this.pump()
    })
  }
}
