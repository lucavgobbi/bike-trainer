import { describe, expect, test } from 'vitest'
import { CadenceCalculator, parseCyclingPowerMeasurement } from './cyclingPower'

const dv = (b: number[]) => new DataView(new Uint8Array(b).buffer)

describe('parseCyclingPowerMeasurement', () => {
  test('power and crank', () => {
    expect(
      parseCyclingPowerMeasurement(dv([0x20, 0x00, 0xfa, 0x00, 0x64, 0x00, 0x00, 0x08])),
    ).toEqual({ power: 250, crank: { revs: 100, eventTime: 2048 } })
  })

  test('skips balance, wheel data before crank', () => {
    expect(
      parseCyclingPowerMeasurement(
        dv([0x31, 0x00, 0xfa, 0x00, 0x64, 0xe8, 0x03, 0x00, 0x00, 0x00, 0x10, 0x64, 0x00, 0x00, 0x08]),
      ),
    ).toEqual({ power: 250, crank: { revs: 100, eventTime: 2048 } })
  })

  test('power only', () => {
    const m = parseCyclingPowerMeasurement(dv([0x00, 0x00, 0x96, 0x00]))
    expect(m).toEqual({ power: 150 })
    expect(m.crank).toBeUndefined()
  })
})

describe('CadenceCalculator', () => {
  test('first call null, then rpm from deltas', () => {
    const c = new CadenceCalculator()
    expect(c.update({ revs: 100, eventTime: 2048 }, 0)).toBeNull()
    expect(c.update({ revs: 101, eventTime: 3072 }, 1000)).toBe(60)
  })

  test('handles counter rollover', () => {
    const c = new CadenceCalculator()
    c.update({ revs: 65535, eventTime: 65300 }, 0)
    expect(c.update({ revs: 0, eventTime: 276 }, 1000)).toBe(120)
  })

  test('holds cadence, then drops to 0 after 2 s without a new event', () => {
    const c = new CadenceCalculator()
    c.update({ revs: 100, eventTime: 2048 }, 0)
    c.update({ revs: 101, eventTime: 3072 }, 1000)
    const same = { revs: 101, eventTime: 3072 }
    expect(c.update(same, 2500)).toBe(60)
    expect(c.update(same, 3100)).toBe(0)
  })
})
