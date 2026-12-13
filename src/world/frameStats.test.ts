import { describe, expect, it } from 'vitest'
import { FrameStatsMeter } from './frameStats'

describe('FrameStatsMeter', () => {
  it('60 frames of 1/60 s read 60 fps and a 16.7 ms worst frame', () => {
    const m = new FrameStatsMeter()
    for (let i = 0; i < 60; i++) m.add(1 / 60)
    const s = m.read('modern')
    expect(s.fps).toBeGreaterThan(59.5)
    expect(s.fps).toBeLessThan(60.5)
    expect(s.worstMs).toBeCloseTo(16.7, 1)
    expect(s.engineId).toBe('modern')
  })

  it('a 100 ms spike is the worst frame, then ages out after the window', () => {
    const m = new FrameStatsMeter()
    for (let i = 0; i < 60; i++) m.add(1 / 60)
    m.add(0.1)
    expect(m.read().worstMs).toBeCloseTo(100, 6)
    for (let i = 0; i < 120; i++) m.add(1 / 60) // 2 s later: still inside the 3 s window
    expect(m.read().worstMs).toBeCloseTo(100, 6)
    for (let i = 0; i < 90; i++) m.add(1 / 60) // 3.5 s after the spike
    expect(m.read().worstMs).toBeCloseTo(16.7, 1)
  })

  it('add allocates nothing: the buffer is fixed and read reuses its object', () => {
    const m = new FrameStatsMeter()
    const buffer = (m as unknown as { dts: Float64Array }).dts
    const length = buffer.length
    for (let i = 0; i < 100_000; i++) m.add(1 / 144)
    expect((m as unknown as { dts: Float64Array }).dts).toBe(buffer)
    expect(buffer.length).toBe(length)
    expect(m.read()).toBe(m.read())
    expect(m.read().fps).toBeCloseTo(144, 0)
  })

  it('ignores zero, negative and non-finite frame times', () => {
    const m = new FrameStatsMeter()
    for (const dt of [0, -1, NaN, Infinity]) m.add(dt)
    expect(m.read()).toMatchObject({ fps: 0, worstMs: 0 })
    m.add(0.02)
    expect(m.read().fps).toBeCloseTo(50, 6)
  })

  it('reset forgets everything', () => {
    const m = new FrameStatsMeter()
    m.add(0.5)
    m.reset()
    expect(m.read()).toMatchObject({ fps: 0, worstMs: 0 })
  })
})
