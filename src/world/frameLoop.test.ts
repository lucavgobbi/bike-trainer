import { describe, expect, it, vi } from 'vitest'
import { FrameLoop, type LoopEnv } from './frameLoop'

function fakeEnv() {
  let cb: ((t: number) => void) | null = null
  let nextId = 1
  let visibility: (() => void) | null = null
  const env = {
    hidden: false,
    requestFrame: vi.fn<(c: (t: number) => void) => number>((c) => {
      cb = c
      return nextId++
    }),
    cancelFrame: vi.fn<() => void>(() => {
      cb = null
    }),
    isHidden: () => env.hidden,
    unsubscribe: vi.fn<() => void>(),
    onVisibilityChange: (c: () => void) => {
      visibility = c
      return env.unsubscribe
    },
    fire(t: number) {
      const c = cb
      cb = null
      c?.(t)
    },
    setHidden(h: boolean) {
      env.hidden = h
      visibility?.()
    },
  }
  return env satisfies LoopEnv & Record<string, unknown>
}

describe('FrameLoop', () => {
  it('bounds dt and starts with 0', () => {
    const env = fakeEnv()
    const dts: number[] = []
    const loop = new FrameLoop((dt) => dts.push(dt), env)
    loop.start()
    env.fire(1000)
    env.fire(1016)
    env.fire(1032)
    env.fire(3032)
    expect(dts[0]).toBe(0)
    expect(dts[1]).toBeCloseTo(0.016, 9)
    expect(dts[2]).toBeCloseTo(0.016, 9)
    expect(dts[3]).toBe(0.1)
  })

  it('start twice schedules once', () => {
    const env = fakeEnv()
    const loop = new FrameLoop(() => {}, env)
    loop.start()
    loop.start()
    expect(env.requestFrame).toHaveBeenCalledTimes(1)
    expect(loop.running).toBe(true)
  })

  it('pauses while hidden and resumes with dt 0', () => {
    const env = fakeEnv()
    const dts: number[] = []
    const loop = new FrameLoop((dt) => dts.push(dt), env)
    loop.start()
    env.fire(1000)
    env.setHidden(true)
    expect(env.cancelFrame).toHaveBeenCalled()
    expect(loop.running).toBe(false)
    env.fire(2000)
    expect(dts).toEqual([0])
    env.setHidden(false)
    expect(loop.running).toBe(true)
    env.fire(9000)
    expect(dts).toEqual([0, 0])
  })

  it('start while hidden waits until visible', () => {
    const env = fakeEnv()
    env.hidden = true
    const loop = new FrameLoop(() => {}, env)
    loop.start()
    expect(env.requestFrame).not.toHaveBeenCalled()
    env.setHidden(false)
    expect(env.requestFrame).toHaveBeenCalledTimes(1)
  })

  it('stop then show stays stopped', () => {
    const env = fakeEnv()
    const loop = new FrameLoop(() => {}, env)
    loop.start()
    loop.stop()
    env.setHidden(true)
    env.setHidden(false)
    expect(env.requestFrame).toHaveBeenCalledTimes(1)
    expect(loop.running).toBe(false)
  })

  it('dispose unsubscribes once and cancels the frame', () => {
    const env = fakeEnv()
    const loop = new FrameLoop(() => {}, env)
    loop.start()
    loop.dispose()
    expect(env.unsubscribe).toHaveBeenCalledTimes(1)
    expect(env.cancelFrame).toHaveBeenCalledTimes(1)
    expect(loop.running).toBe(false)
  })

  it('start() inside onFrame keeps a single chain', () => {
    const env = fakeEnv()
    let frames = 0
    const loop: FrameLoop = new FrameLoop(() => {
      frames++
      loop.start()
    }, env)
    loop.start()
    env.fire(1000)
    expect(env.requestFrame).toHaveBeenCalledTimes(2)
    env.fire(1016)
    env.fire(1032)
    expect(frames).toBe(3)
    expect(env.requestFrame).toHaveBeenCalledTimes(4)
  })

  it('ignores a stale callback delivered after stop + start', () => {
    const env = fakeEnv()
    const dts: number[] = []
    const loop = new FrameLoop((dt) => dts.push(dt), env)
    loop.start()
    const stale = env.requestFrame.mock.calls[0][0]
    loop.stop()
    loop.start()
    stale(500)
    expect(dts).toEqual([])
    env.fire(1000)
    expect(dts).toEqual([0])
    expect(env.requestFrame).toHaveBeenCalledTimes(3)
  })
})
